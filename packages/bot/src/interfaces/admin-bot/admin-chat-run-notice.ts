import type { RunNotice } from '../../application/ports/run-notice'
import type { PublishedPost } from '../../domain/post'
import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import { AdminBotText } from './admin-bot-texts'
import { AdminChatMessenger, type AdminChatMessengerOptions } from './admin-chat-messenger'
import { partialDeliveryText } from './format-partial-delivery'
import { formatMoment } from './format-statistics'

/** The most characters of an error or a rejection reason a notice shows. */
const REASON_LENGTH = 200

/** The notices of the scheduled runs (task 6.16), sent by the admin bot to the admin chat. */
export class AdminChatRunNotice implements RunNotice {
  private readonly messenger: AdminChatMessenger
  private readonly clean: CleanSecrets

  constructor(options: AdminChatMessengerOptions) {
    this.messenger = new AdminChatMessenger(options)
    this.clean = options.clean ?? secretCleaner()
  }

  async runFailed(startedAt: Date, reason: string, inARow: number): Promise<void> {
    await this.send(AdminBotText.ScheduledRunFailed(formatMoment(startedAt), this.shortened(reason), inARow))
  }

  async runsRecovered(startedAt: Date, failed: number): Promise<void> {
    await this.send(AdminBotText.ScheduledRunsRecovered(formatMoment(startedAt), failed))
  }

  async postRejected(startedAt: Date, postId: string, reason: string): Promise<void> {
    const line = AdminBotText.RunRejected(postId, this.shortened(reason))
    await this.send(AdminBotText.ScheduledRunPost(formatMoment(startedAt), line))
  }

  async postNotDelivered(startedAt: Date, postId: string): Promise<void> {
    const line = AdminBotText.RunNotDelivered(postId)
    await this.send(AdminBotText.ScheduledRunPost(formatMoment(startedAt), line))
  }

  async postPartlyDelivered(startedAt: Date, post: PublishedPost): Promise<void> {
    const text = partialDeliveryText(post, (reason) => this.shortened(reason))
    if (text !== undefined) {
      await this.send(AdminBotText.ScheduledRunPost(formatMoment(startedAt), text))
    }
  }

  async runInterrupted(at: Date, reason: string): Promise<void> {
    await this.send(AdminBotText.ScheduledRunInterrupted(formatMoment(at), this.shortened(reason)))
  }

  /** Cleaned before it is cut, so a cut never leaves a part of a secret. */
  private shortened(reason: string): string {
    return this.clean(reason).slice(0, REASON_LENGTH)
  }

  private async send(text: string): Promise<void> {
    await this.messenger.send(text)
  }
}
