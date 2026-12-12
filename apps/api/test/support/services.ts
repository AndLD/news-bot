import { systemClock } from '@news-bot/kernel'
import { AccessTokenAuthenticator } from '@news-bot/modules/accounts'
import { createDatabase } from '@news-bot/modules/database'
import type { ApiServices } from '../../src/services.js'

/** The services of an API under test: a store that is never reached unless a test gives its own, and no user. */
export const testServices = (overrides: Partial<ApiServices> = {}): ApiServices => ({
  isReady: () => Promise.resolve(true),
  database: createDatabase('postgresql://nobody@localhost:9/none'),
  authenticator: new AccessTokenAuthenticator(''),
  clock: systemClock,
  encrypter: null,
  telegramApiUrl: 'http://localhost:9',
  ...overrides
})
