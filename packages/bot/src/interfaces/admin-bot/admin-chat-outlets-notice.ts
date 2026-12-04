import { Api } from 'grammy'

import type { OutletsNotice } from '../../application/ports/outlets-notice'
import type { Outlet } from '../../domain/outlet'
import { formatOutletsAdded } from './format-outlets'

export interface AdminChatOutletsNoticeOptions {
  /** The token of the admin bot, a member of the admin chat. */
  readonly token: string
  readonly apiUrl: string
  readonly chatId: number
}

/** The notice of the outlets a run added (task 8.5), sent by the admin bot to the admin chat. */
export class AdminChatOutletsNotice implements OutletsNotice {
  private readonly api: Api

  constructor(private readonly options: AdminChatOutletsNoticeOptions) {
    this.api = new Api(options.token, { apiRoot: options.apiUrl })
  }

  async outletsAdded(outlets: readonly Outlet[]): Promise<void> {
    await this.api.sendMessage(this.options.chatId, formatOutletsAdded(outlets))
  }
}
