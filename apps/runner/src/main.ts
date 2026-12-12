import { assertSchemaIsCurrent, createDatabase } from '@news-bot/modules/database'
import { createRunner } from './create-runner.js'
import { startHealthServer } from './health-server.js'

const DEFAULT_HEALTH_PORT = 3002

// The runner never migrates: it refuses to start on a schema older than it needs, until the API has migrated (record 0003)
const database = createDatabase(process.env['DATABASE_URL'] ?? '')
await assertSchemaIsCurrent(database)
await database.$disconnect()

await createRunner({})
await startHealthServer(Number(process.env['RUNNER_HEALTH_PORT'] ?? DEFAULT_HEALTH_PORT))
