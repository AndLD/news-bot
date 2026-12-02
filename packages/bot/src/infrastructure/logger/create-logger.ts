import { pino, type DestinationStream, type Logger } from 'pino'

import type { LogLevel } from './log-level'

export type { Logger } from 'pino'

/** The keys whose values are never written (stack §3: never log a token, a key or a connection string), at any of the first three levels. */
const SECRET_KEYS = ['token', 'publisherToken', 'adminToken', 'apiKey', 'uri', 'password', 'authorization']
const REDACTED_PATHS = SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`])

/** The logger of the process: JSON lines to standard output, or to `destination` when given (tests). */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  const options = { level, base: { service: 'news-bot' }, redact: { paths: REDACTED_PATHS } }
  return destination ? pino(options, destination) : pino(options)
}
