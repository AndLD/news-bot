import type { AdminChatMembership } from '../ports/admin-chat-membership'
import type { Clock } from '../ports/clock'

/** How long an answer of the admin chat is kept: short, so a person removed from the chat loses access within a minute. */
export const ACCESS_CACHE_MS = 60_000

/** The part of the logger the access rule writes to. */
export interface AccessLog {
  warn(fields: object, message: string): void
}

export interface AdminAccessOptions {
  readonly membership: AdminChatMembership
  readonly clock: Clock
  readonly log: AccessLog
  readonly cacheMs?: number
}

interface Remembered {
  readonly isAdministrator: boolean
  readonly until: number
}

/**
 * The access rule of the admin bot ([administration](../../../../../docs/product/administration.md)): an administrator is a member of the
 * admin chat. The answer for a person is kept for a short time; when the admin chat cannot be asked, the person is refused and nothing is kept.
 */
export class AdminAccess {
  private readonly remembered = new Map<number, Remembered>()
  private readonly cacheMs: number

  constructor(private readonly options: AdminAccessOptions) {
    this.cacheMs = options.cacheMs ?? ACCESS_CACHE_MS
  }

  async isAdministrator(userId: number): Promise<boolean> {
    const now = this.options.clock.now().getTime()
    const known = this.remembered.get(userId)
    if (known !== undefined && known.until > now) {
      return known.isAdministrator
    }
    try {
      const isAdministrator = await this.options.membership.isMember(userId)
      this.remembered.set(userId, { isAdministrator, until: now + this.cacheMs })
      return isAdministrator
    } catch (error) {
      this.remembered.delete(userId)
      this.options.log.warn({ err: error }, 'the admin chat could not be asked, the person is refused')
      return false
    }
  }
}
