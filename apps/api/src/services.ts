import type { Clock } from '@news-bot/kernel'
import type { Authenticator } from '@news-bot/modules/accounts'
import type { Database } from '@news-bot/modules/database'
import type { Readiness } from './readiness.js'

/** What the API's process makes at its start and its modules share. */
export interface ApiServices {
  readonly isReady: Readiness
  readonly database: Database
  readonly authenticator: Authenticator
  readonly clock: Clock
}
