import { logLevelSchema, portSchema } from '@news-bot/kernel'
import { z } from 'zod'

export const environmentSchema = z.object({
  /** The pooled connection (record 0003). */
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  RUNNER_HEALTH_PORT: portSchema.default(3002),
  LOG_LEVEL: logLevelSchema
})
