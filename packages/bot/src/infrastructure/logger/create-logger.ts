import { pino, type DestinationStream, type Logger } from 'pino'

import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import type { LogLevel } from './log-level'
import { serializeError } from './serialize-error'

export type { Logger } from 'pino'

/** The keys whose values are never written (stack §3: never log a token, a key or a connection string), at any of the first three levels. */
const SECRET_KEYS = ['token', 'publisherToken', 'adminToken', 'apiKey', 'uri', 'password', 'authorization']
const REDACTED_PATHS = SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`])

/**
 * The logger of the process: JSON lines to standard output, or to `destination` when given (tests). Every finished line is cleaned of secrets
 * (I-25), whatever field holds them, so no caller has to remember it.
 */
export function createLogger(
  level: LogLevel,
  destination?: DestinationStream,
  clean: CleanSecrets = secretCleaner()
): Logger {
  const options = {
    level,
    base: { service: 'news-bot' },
    redact: { paths: REDACTED_PATHS },
    serializers: { err: serializeError },
    hooks: { streamWrite: clean }
  }
  return destination ? pino(options, destination) : pino(options)
}
