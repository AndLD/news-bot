/** The levels of the logger, lowest last. */
export const LogLevel = {
  Fatal: 'fatal',
  Error: 'error',
  Warn: 'warn',
  Info: 'info',
  Debug: 'debug',
  Trace: 'trace',
  Silent: 'silent'
} as const

export type LogLevel = (typeof LogLevel)[keyof typeof LogLevel]
