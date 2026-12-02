import { Api, GrammyError, HttpError } from 'grammy'

import { MessageDeleteFailed } from '../../application/errors/message-delete-failed'
import type { MessageDeleter } from '../../application/ports/message-deleter'
import type { Channel } from '../../domain/channel'
import { wait } from '../http/retry-with-backoff'

const BAD_REQUEST = 400
const TOO_MANY_REQUESTS = 429
const MAX_TRIES = 3
const DEFAULT_RETRY_AFTER_SECONDS = 1
/** What Telegram says of a message that is not there any more. */
const GONE = /message to delete not found/i

export interface TelegramMessageDeleterOptions {
  /** The token of the publisher bot, an admin of the channels with the right to delete messages. */
  readonly token: string
  readonly apiUrl: string
  /** Waits for the time Telegram gives after a rate limit; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
}

/**
 * The Telegram adapter of `MessageDeleter` (task 5.1): `deleteMessage` as the publisher bot. A message Telegram does not find is already gone,
 * so it is deleted; a rate limit waits the time Telegram gives, at most 3 tries; any other refusal or failure to reach Telegram is a
 * `MessageDeleteFailed`, whose message never holds the token.
 */
export class TelegramMessageDeleter implements MessageDeleter {
  private readonly api: Api
  private readonly sleep: (ms: number) => Promise<void>

  constructor(options: TelegramMessageDeleterOptions) {
    this.api = new Api(options.token, { apiRoot: options.apiUrl })
    this.sleep = options.sleep ?? wait
  }

  async deleteMessage(channel: Channel, messageId: string): Promise<void> {
    for (let tries = 1; ; tries += 1) {
      try {
        await this.api.deleteMessage(channel.address, Number(messageId))
        return
      } catch (error) {
        if (error instanceof GrammyError) {
          if (error.error_code === BAD_REQUEST && GONE.test(error.description)) {
            return
          }
          if (error.error_code === TOO_MANY_REQUESTS && tries < MAX_TRIES) {
            await this.sleep((error.parameters.retry_after ?? DEFAULT_RETRY_AFTER_SECONDS) * 1000)
            continue
          }
          throw new MessageDeleteFailed(`Telegram refused with ${String(error.error_code)}: ${error.description}`)
        }
        if (error instanceof HttpError) {
          throw new MessageDeleteFailed('Telegram could not be reached')
        }
        throw error
      }
    }
  }
}
