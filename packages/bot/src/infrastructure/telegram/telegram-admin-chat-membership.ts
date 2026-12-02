import { Api, GrammyError } from 'grammy'

import type { AdminChatMembership } from '../../application/ports/admin-chat-membership'

const BAD_REQUEST = 400
/** The statuses of a chat member that count as being in the chat; `restricted` counts only while `is_member` holds. */
const MEMBER_STATUSES: readonly string[] = ['creator', 'administrator', 'member']

export interface TelegramAdminChatMembershipOptions {
  /** The token of the admin bot, which must be in the admin chat. */
  readonly token: string
  readonly apiUrl: string
  readonly chatId: number
}

/**
 * The Telegram adapter of `AdminChatMembership` (task 5.3): `getChatMember` of the admin chat. A person Telegram does not know in the chat
 * (a refusal with code 400) is not a member; any other failure rejects.
 */
export class TelegramAdminChatMembership implements AdminChatMembership {
  private readonly api: Api

  constructor(private readonly options: TelegramAdminChatMembershipOptions) {
    this.api = new Api(options.token, { apiRoot: options.apiUrl })
  }

  async isMember(userId: number): Promise<boolean> {
    try {
      const member = await this.api.getChatMember(this.options.chatId, userId)
      return MEMBER_STATUSES.includes(member.status) || (member.status === 'restricted' && member.is_member)
    } catch (error) {
      if (error instanceof GrammyError && error.error_code === BAD_REQUEST) {
        return false
      }
      throw error
    }
  }
}
