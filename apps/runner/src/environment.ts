import { logLevelSchema, portSchema } from '@news-bot/kernel'
import { runSettingsEnvironment } from '@news-bot/modules/runs'
import { z } from 'zod'

export const environmentSchema = z.object({
  /** The pooled connection (record 0003). */
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  RUNNER_HEALTH_PORT: portSchema.default(3002),
  /** The secrets (record 0008): the current public key, and the private keys, the retiring ones too, separated by commas; none refuses the runs that need a secret. */
  SECRETS_PUBLIC_KEY: z.string().default(''),
  SECRETS_PRIVATE_KEYS: z.string().default(''),
  ...runSettingsEnvironment,
  LOG_LEVEL: logLevelSchema
})
