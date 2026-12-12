import { readEnvironment } from '@news-bot/kernel'
import { assertSchemaIsCurrent, createDatabase } from '@news-bot/modules/database'
import { createLogger, NestLogger } from '@news-bot/modules/logging'
import { BullMqJobQueue } from '@news-bot/modules/queue'
import { createRunner } from './create-runner.js'
import { environmentSchema } from './environment.js'
import { startHealthServer } from './health-server.js'

const environment = readEnvironment(environmentSchema, process.env)
const logger = createLogger({ service: 'runner', level: environment.LOG_LEVEL })

try {
  // The runner never migrates: it refuses to start on a schema older than it needs, until the API has migrated (record 0003)
  const database = createDatabase(environment.DATABASE_URL)
  await assertSchemaIsCurrent(database)
  await database.$disconnect()

  const queue = new BullMqJobQueue(environment.REDIS_URL)
  await createRunner({ logger: new NestLogger(logger) })
  await startHealthServer(environment.RUNNER_HEALTH_PORT, () => queue.isReachable())
} catch (error) {
  logger.error({ err: error }, 'The runner could not start')
  process.exit(1)
}
