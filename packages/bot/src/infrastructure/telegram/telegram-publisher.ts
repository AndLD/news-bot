import type { Logger } from 'pino'

import type { ChannelFailure, Publication, Publisher } from '../../application/ports/publisher'
import type { Channel, ChannelMessages } from '../../domain/channel'
import { Network } from '../../domain/network'
import { MediaKind } from '../../domain/media-kind'
import type { PostMedia } from '../../domain/post-template'
import type { RenderedPost } from '../../domain/render-post'
import { splitPost } from '../../domain/split-post'
import { wait } from '../http/retry-with-backoff'
import { parseTelegramAddress, sendParamsOf, type TelegramTarget } from './telegram-address'

const HTTP_TOO_MANY_REQUESTS = 429
const MAX_TRIES = 3
const REQUEST_TIMEOUT_MS = 30_000
const DEFAULT_RETRY_AFTER_SECONDS = 1

export interface TelegramPublisherOptions {
  /** The token of the publisher bot. */
  readonly token: string
  /** The address of the Telegram Bot API, with no trailing slash. */
  readonly apiUrl: string
  /** The channels to publish to, each an @username, a -100… id, or a -100…/<topic id> topic of a forum group. */
  readonly channels: readonly string[]
  readonly logger: Pick<Logger, 'warn'>
  /** Waits for the time Telegram gives after a rate limit; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  readonly requestTimeoutMs?: number
}

/** A send that Telegram refused or that could not be made; the message says why and never holds the token. */
class SendFailed extends Error {}

interface BotApiAnswer {
  readonly ok?: boolean
  readonly result?: { readonly message_id?: number }
  readonly description?: string
  readonly parameters?: { readonly retry_after?: number }
}

const MEDIA_METHODS = {
  [MediaKind.Photo]: { method: 'sendPhoto', field: 'photo' },
  [MediaKind.Video]: { method: 'sendVideo', field: 'video' }
} as const

/**
 * The Telegram adapter of the `Publisher` port (task 4.5): to each channel in turn, the media of the post with no caption, then its text split
 * between news items (task 4.4), keeping the id of every message. A rate limit waits the time Telegram gives and tries again, at most 3 tries;
 * any other refusal, or a channel that cannot be reached, fails that channel alone and is logged, and the others go on. A channel that names a
 * topic of a forum group gets every message in that topic (issue I-3).
 */
export class TelegramPublisher implements Publisher {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly requestTimeoutMs: number

  constructor(private readonly options: TelegramPublisherOptions) {
    this.sleep = options.sleep ?? wait
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  async publish(post: RenderedPost): Promise<Publication> {
    const texts = splitPost(post.blocks)
    const delivered: ChannelMessages[] = []
    const failed: ChannelFailure[] = []
    for (const address of this.options.channels) {
      const channel: Channel = { network: Network.Telegram, address }
      const target = parseTelegramAddress(address)
      const messageIds: string[] = []
      try {
        if (post.media !== undefined) {
          messageIds.push(await this.sendMedia(target, post.media))
        }
        for (const text of texts) {
          messageIds.push(await this.sendText(target, text))
        }
        delivered.push({ channel, messageIds })
      } catch (error) {
        if (!(error instanceof SendFailed)) {
          throw error
        }
        this.options.logger.warn(
          { channel: address, reason: error.message, sent: messageIds.length },
          'a channel did not get the post'
        )
        failed.push({ channel, reason: error.message, messageIds })
      }
    }
    return { delivered, failed }
  }

  private sendMedia(target: TelegramTarget, media: PostMedia): Promise<string> {
    const { method, field } = MEDIA_METHODS[media.kind]
    return this.send(method, { ...sendParamsOf(target), [field]: media.url })
  }

  private sendText(target: TelegramTarget, text: string): Promise<string> {
    return this.send('sendMessage', {
      ...sendParamsOf(target),
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true }
    })
  }

  /** Calls a method of the Bot API and returns the id of the message it sent; waits out a rate limit. */
  private async send(method: string, params: Record<string, unknown>): Promise<string> {
    for (let tries = 1; ; tries++) {
      const { status, answer } = await this.call(method, params)
      if (status === HTTP_TOO_MANY_REQUESTS && tries < MAX_TRIES) {
        await this.sleep((answer.parameters?.retry_after ?? DEFAULT_RETRY_AFTER_SECONDS) * 1000)
        continue
      }
      const messageId = answer.result?.message_id
      if (status < 300 && answer.ok === true && messageId !== undefined) {
        return String(messageId)
      }
      throw new SendFailed(
        `Telegram refused ${method} with status ${String(status)}: ${answer.description ?? 'no description'}`
      )
    }
  }

  private async call(
    method: string,
    params: Record<string, unknown>
  ): Promise<{ status: number; answer: BotApiAnswer }> {
    let response: Response
    try {
      response = await fetch(`${this.options.apiUrl}/bot${this.options.token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(this.requestTimeoutMs)
      })
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
      throw new SendFailed(
        timedOut ? `Telegram did not answer ${method} in time` : `Telegram could not be reached for ${method}`
      )
    }
    try {
      return { status: response.status, answer: (await response.json()) as BotApiAnswer }
    } catch {
      throw new SendFailed(
        `Telegram answered ${method} with status ${String(response.status)} and a body that is not JSON`
      )
    }
  }
}
