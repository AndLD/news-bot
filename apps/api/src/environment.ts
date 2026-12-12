import { logLevelSchema, portSchema } from '@news-bot/kernel'
import { z } from 'zod'

export const environmentSchema = z.object({
  API_PORT: portSchema.default(3001),
  /** The pooled connection of the queries, and the direct one of the migrations (record 0003). */
  DATABASE_URL: z.url(),
  DIRECT_DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  LOG_LEVEL: logLevelSchema
})
