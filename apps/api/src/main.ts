import { migrateDatabase } from '@news-bot/modules/database'
import { createApp } from './create-app.js'

const DEFAULT_PORT = 3001

// The schema is brought up to date before anything is served (record 0003); the runner waits for it
await migrateDatabase(process.env['DIRECT_DATABASE_URL'] ?? '')

const app = await createApp({})
await app.listen(Number(process.env['API_PORT'] ?? DEFAULT_PORT))
