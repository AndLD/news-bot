import type { Logger } from 'pino'

import type { ChannelFailure, Publication, Publisher, RestDelivery } from '../../application/ports/publisher'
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
/** The waits before the second and the third try of a send that failed at the network level (I-33). */
const NETWORK_BACKOFF_MS: readonly number[] = [1000, 3000]
/** How deep the causes of a network error are searched for its code. */
const CAUSE_DEPTH = 4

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

/**
 * A send that Telegram refused or that could not be made; the message says why and never holds the token. It is `uncertain` when Telegram did
 * not answer in time, so the message may have gone out.
 */
class SendFailed extends Error {
  constructor(
    message: string,
    readonly uncertain = false
  ) {
    super(message)
  }
}

/** A send that failed before Telegram answered, the connection refused or reset: no message went out, so it is tried again (I-33). */
class NetworkFailure extends Error {
  constructor(
    readonly method: string,
    readonly code: string | undefined
  ) {
    super(`Telegram could not be reached for ${method}${code === undefined ? '' : ` (${code})`}`)
  }
}

/** One message of a post in a channel: its media, or one of the texts it is split into. */
type OutgoingMessage = { readonly media: PostMedia } | { readonly text: string }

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
 * between news items (task 4.4), keeping the id of every message. A rate limit waits the time Telegram gives and tries again, and a send that
 * failed at the network level waits 1, then 3 seconds (I-33), at most 3 tries in all; a send that got no answer in time is not tried again, as
 * its message may have gone out. Any other refusal, or a channel that cannot be reached, fails that channel alone and is logged with the code
 * of the network error, and the others go on. A channel that names a topic of a forum group gets every message in that topic (issue I-3). The
 * rest of a post goes to one channel from a given message on, in the same order (I-33).
 */
export class TelegramPublisher implements Publisher {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly requestTimeoutMs: number

  constructor(private readonly options: TelegramPublisherOptions) {
    this.sleep = options.sleep ?? wait
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  async publish(post: RenderedPost): Promise<Publication> {
    const messages = messagesOf(post)
    const delivered: ChannelMessages[] = []
    const failed: ChannelFailure[] = []
    for (const address of this.options.channels) {
      const channel: Channel = { network: Network.Telegram, address }
      const { messageIds, failure } = await this.sendFrom(channel, messages, 0)
      if (failure === undefined) {
        delivered.push({ channel, messageIds })
      } else {
        failed.push({ channel, messageIds, reason: failure.reason, ...(failure.uncertain ? { uncertain: true } : {}) })
      }
    }
    return { delivered, failed }
  }

  async sendRest(post: RenderedPost, channel: Channel, from: number): Promise<RestDelivery> {
    return this.sendFrom(channel, messagesOf(post), from)
  }

  /** Sends `messages` to the channel from the one at `from` on, and stops at the first that fails. */
  private async sendFrom(
    channel: Channel,
    messages: readonly OutgoingMessage[],
    from: number
  ): Promise<{ readonly messageIds: string[]; readonly failure?: { reason: string; uncertain: boolean } }> {
    const target = parseTelegramAddress(channel.address)
    const messageIds: string[] = []
    try {
      for (const message of messages.slice(from)) {
        messageIds.push(
          await ('media' in message ? this.sendMedia(target, message.media) : this.sendText(target, message.text))
        )
      }
      return { messageIds }
    } catch (error) {
      if (!(error instanceof SendFailed)) {
        throw error
      }
      this.options.logger.warn(
        { channel: channel.address, reason: error.message, sent: from + messageIds.length, of: messages.length },
        'a channel did not get the post'
      )
      return { messageIds, failure: { reason: error.message, uncertain: error.uncertain } }
    }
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

  /** Calls a method of the Bot API and returns the id of the message it sent; waits out a rate limit and a failure of the network. */
  private async send(method: string, params: Record<string, unknown>): Promise<string> {
    for (let tries = 1; ; tries++) {
      let called: { status: number; answer: BotApiAnswer }
      try {
        called = await this.call(method, params)
      } catch (error) {
        if (!(error instanceof NetworkFailure)) {
          throw error
        }
        if (tries >= MAX_TRIES) {
          throw new SendFailed(`${error.message}, tries made: ${String(tries)}`)
        }
        this.options.logger.warn(
          { method, code: error.code, try: tries },
          'a send to Telegram failed, it is tried again'
        )
        await this.sleep(NETWORK_BACKOFF_MS[tries - 1] ?? 0)
        continue
      }
      const { status, answer } = called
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
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new SendFailed(`Telegram did not answer ${method} in time`, true)
      }
      throw new NetworkFailure(method, codeOf(error))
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

/** The messages of a post in a channel, in the order they go out: its media, then its texts split between news items. */
function messagesOf(post: RenderedPost): readonly OutgoingMessage[] {
  return [
    ...(post.media === undefined ? [] : [{ media: post.media }]),
    ...splitPost(post.blocks).map((text) => ({ text }))
  ]
}

/** The code of a network error (`ECONNRESET`, `UND_ERR_SOCKET`…), which `fetch` puts in a cause of its error; undefined when there is none. */
function codeOf(error: unknown): string | undefined {
  let current: unknown = error
  for (let depth = 0; depth < CAUSE_DEPTH && typeof current === 'object' && current !== null; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string') {
      return code
    }
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}
