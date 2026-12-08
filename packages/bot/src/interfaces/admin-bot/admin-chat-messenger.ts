import { setTimeout as delay } from 'node:timers/promises'

import { Api, GrammyError, HttpError } from 'grammy'

import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import { cleanSentText } from './clean-sent-text'

/**
 * The bounds of one message (I-26), which holds its run about a minute at most: up to four requests of ten seconds each, and up to twenty
 * seconds of waiting between them (2, 4 and 8 seconds, or what a limit of requests names).
 */
const MAX_TRIES = 4
const REQUEST_TIMEOUT_SECONDS = 10
const FIRST_WAIT_MS = 2000
const MAX_TOTAL_WAIT_MS = 20_000

const TOO_MANY_REQUESTS = 429
const FIRST_SERVER_ERROR = 500

export interface AdminChatMessengerOptions {
  /** The token of the admin bot, a member of the admin chat. */
  readonly token: string
  readonly apiUrl: string
  readonly chatId: number
  /** The cleaning of secrets with the configured keys; without one, only the forms of a token and of a password are cleaned. */
  readonly clean?: CleanSecrets
  /** The wait between two tries: a real one unless a test gives another. */
  readonly sleep?: (ms: number) => Promise<void>
}

/**
 * How long to wait before trying again after `error`, which the `tries`th request gave; undefined for a refusal no later try would change. A
 * network error (a timeout included), an error of Telegram's server and a limit of requests are worth another try.
 */
function waitAfter(error: unknown, tries: number): number | undefined {
  const backoff = FIRST_WAIT_MS * 2 ** (tries - 1)
  if (error instanceof HttpError) {
    return backoff
  }
  if (!(error instanceof GrammyError)) {
    return undefined
  }
  if (error.error_code === TOO_MANY_REQUESTS) {
    return Math.max(backoff, (error.parameters.retry_after ?? 0) * 1000)
  }
  return error.error_code >= FIRST_SERVER_ERROR ? backoff : undefined
}

/**
 * Sends what the bot itself tells the admin chat, with no one waiting for it: a message that fails is tried again (I-26), and after the last try
 * its error is thrown, for the caller to log.
 */
export class AdminChatMessenger {
  private readonly api: Api
  private readonly sleep: (ms: number) => Promise<void>

  constructor(private readonly options: AdminChatMessengerOptions) {
    this.api = new Api(options.token, { apiRoot: options.apiUrl, timeoutSeconds: REQUEST_TIMEOUT_SECONDS })
    cleanSentText(this.api, options.clean ?? secretCleaner())
    this.sleep = options.sleep ?? ((ms) => delay(ms))
  }

  async send(text: string): Promise<void> {
    let waited = 0
    for (let tries = 1; ; tries++) {
      try {
        await this.api.sendMessage(this.options.chatId, text)
        return
      } catch (error) {
        const pause = waitAfter(error, tries)
        if (pause === undefined || tries >= MAX_TRIES || waited + pause > MAX_TOTAL_WAIT_MS) {
          throw error
        }
        waited += pause
        await this.sleep(pause)
      }
    }
  }
}
