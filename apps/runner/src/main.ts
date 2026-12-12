import { assertSchemaIsCurrent, createDatabase } from '@news-bot/modules/database'
import { createRunner } from './create-runner.js'

// The runner never migrates: it refuses to start on a schema older than it needs, until the API has migrated (record 0003)
const database = createDatabase(process.env['DATABASE_URL'] ?? '')
await assertSchemaIsCurrent(database)
await database.$disconnect()

await createRunner({})
