import type { OutletsNotice } from '../../application/ports/outlets-notice'
import type { Outlet } from '../../domain/outlet'
import { AdminChatMessenger, type AdminChatMessengerOptions } from './admin-chat-messenger'
import { formatOutletsAdded } from './format-outlets'

/** The notice of the outlets a run added (task 8.5), sent by the admin bot to the admin chat. */
export class AdminChatOutletsNotice implements OutletsNotice {
  private readonly messenger: AdminChatMessenger

  constructor(options: AdminChatMessengerOptions) {
    this.messenger = new AdminChatMessenger(options)
  }

  async outletsAdded(outlets: readonly Outlet[]): Promise<void> {
    await this.messenger.send(formatOutletsAdded(outlets))
  }
}
