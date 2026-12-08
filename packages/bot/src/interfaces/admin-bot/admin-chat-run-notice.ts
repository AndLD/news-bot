import { Api } from 'grammy'

import type { RunNotice } from '../../application/ports/run-notice'
import { AdminBotText } from './admin-bot-texts'
import { formatMoment } from './format-statistics'

/** The most characters of an error or a rejection reason a notice shows. */
const REASON_LENGTH = 200

/** A notice is not worth holding the runner for the Telegram library's own 500 seconds. */
const TIMEOUT_SECONDS = 30

export interface AdminChatRunNoticeOptions {
  /** The token of the admin bot, a member of the admin chat. */
  readonly token: string
  readonly apiUrl: string
  readonly chatId: number
}

/** The notices of the scheduled runs (task 6.16), sent by the admin bot to the admin chat. */
export class AdminChatRunNotice implements RunNotice {
  private readonly api: Api

  constructor(private readonly options: AdminChatRunNoticeOptions) {
    this.api = new Api(options.token, { apiRoot: options.apiUrl, timeoutSeconds: TIMEOUT_SECONDS })
  }

  async runFailed(startedAt: Date, reason: string, inARow: number): Promise<void> {
    await this.send(AdminBotText.ScheduledRunFailed(formatMoment(startedAt), reason.slice(0, REASON_LENGTH), inARow))
  }

  async runsRecovered(startedAt: Date, failed: number): Promise<void> {
    await this.send(AdminBotText.ScheduledRunsRecovered(formatMoment(startedAt), failed))
  }

  async postRejected(startedAt: Date, postId: string, reason: string): Promise<void> {
    const line = AdminBotText.RunRejected(postId, reason.slice(0, REASON_LENGTH))
    await this.send(AdminBotText.ScheduledRunPost(formatMoment(startedAt), line))
  }

  async postNotDelivered(startedAt: Date, postId: string): Promise<void> {
    const line = AdminBotText.RunNotDelivered(postId)
    await this.send(AdminBotText.ScheduledRunPost(formatMoment(startedAt), line))
  }

  async runInterrupted(at: Date, reason: string): Promise<void> {
    await this.send(AdminBotText.ScheduledRunInterrupted(formatMoment(at), reason.slice(0, REASON_LENGTH)))
  }

  private async send(text: string): Promise<void> {
    await this.api.sendMessage(this.options.chatId, text)
  }
}
