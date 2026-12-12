import { readEnvironment, systemClock } from '@news-bot/kernel'
import { AccessTokenAuthenticator } from '@news-bot/modules/accounts'
import { createDatabase, migrateDatabase } from '@news-bot/modules/database'
import { createLogger, NestLogger } from '@news-bot/modules/logging'
import { BullMqJobQueue } from '@news-bot/modules/queue'
import { createApp } from './create-app.js'
import { environmentSchema } from './environment.js'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'api', level: environment.LOG_LEVEL })

try {
  // The schema is brought up to date before anything is served (record 0003); the runner waits for it
  await migrateDatabase(environment.DIRECT_DATABASE_URL)
  const queue = new BullMqJobQueue(environment.REDIS_URL)
  const app = await createApp(
    { logger: new NestLogger(logger) },
    {
      isReady: () => queue.isReachable(),
      database: createDatabase(environment.DATABASE_URL),
      authenticator: new AccessTokenAuthenticator(environment.API_ACCESS_TOKENS),
      clock: systemClock
    }
  )
  await app.listen(environment.API_PORT)
} catch (error) {
  logger.error({ err: error }, 'The API could not start')
  process.exit(1)
}
