import { createApp } from './create-app.js'

const DEFAULT_PORT = 3001

const app = await createApp({})
await app.listen(Number(process.env['API_PORT'] ?? DEFAULT_PORT))
