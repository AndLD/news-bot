// The composition root of the process (stack §2): it reads the configuration, builds the adapters and starts the jobs; it is the only file that
// knows every layer. The later tasks add the adapters, the use cases, the scheduled jobs and the admin bot here.
import { resolve } from 'node:path'

import { Bot } from 'grammy'
import type { DestinationStream } from 'pino'

import { loadConfig } from './infrastructure/config/load-config'
import { createLogger, type Logger } from './infrastructure/logger/create-logger'
import { LogLevel } from './infrastructure/logger/log-level'
import { loadOwnerFiles, readTextFrom } from './infrastructure/owner-files/load-owner-files'

/** The running process: `stop` ends what it started and may be called more than once. */
export interface Application {
  readonly logger: Logger
  stop(): Promise<void>
}

/** The part of the Node process the root uses, so a test can drive it. */
export interface HostProcess {
  readonly env: Readonly<Record<string, string | undefined>>
  exitCode?: number | string | null | undefined
  once(signal: NodeJS.Signals, listener: () => void): unknown
}

const STOP_SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGINT']

// The relative paths of the owner-edited files are read from the package folder, from the sources and from dist/ alike
const PACKAGE_ROOT = resolve(__dirname, '..')

/**
 * Reads the configuration and the files the owner edits, and starts the process; throws a `ConfigError` when the environment is invalid
 * and an `OwnerFileError` when a file is.
 */
export function startApplication(
  environment: Readonly<Record<string, string | undefined>>,
  destination?: DestinationStream
): Application {
  const config = loadConfig(environment)
  const ownerFiles = loadOwnerFiles(config.files, readTextFrom(PACKAGE_ROOT))
  const logger = createLogger(config.logLevel, destination)
  logger.info(
    { channels: config.telegram.channels.length, schedule: config.search.schedule, topics: ownerFiles.topics.length },
    'started'
  )

  // The admin bot reads its updates by long polling (stack §1); its commands come with the admin bot's tasks, until then it reads and drops them
  const adminBot = new Bot(config.telegram.adminToken, { client: { apiRoot: config.telegram.apiUrl } })
  let stopped: Promise<void> | undefined
  const polling = adminBot
    .start({
      onStart: () => {
        logger.info('admin bot polling')
      }
    })
    .catch((error: unknown) => {
      if (!stopped) {
        logger.error({ err: error }, 'the admin bot stopped polling')
      }
    })

  const stop = async (): Promise<void> => {
    await adminBot.stop().catch((error: unknown) => {
      logger.warn({ err: error }, 'the admin bot could not confirm its last update')
    })
    await polling
    logger.info('stopped')
  }
  return {
    logger,
    stop: (): Promise<void> => (stopped ??= stop())
  }
}

/** Starts the process and stops it on SIGTERM or SIGINT; an invalid configuration is logged and ends the process with exit code 1. */
export function run(host: HostProcess, destination?: DestinationStream): Application | undefined {
  let application: Application
  try {
    application = startApplication(host.env, destination)
  } catch (error) {
    createLogger(LogLevel.Info, destination).fatal({ err: error }, 'the process could not start')
    host.exitCode = 1
    return undefined
  }
  for (const signal of STOP_SIGNALS) {
    host.once(signal, () => {
      application.logger.info({ signal }, 'stop signal received')
      void application.stop().then(() => {
        host.exitCode = 0
      })
    })
  }
  return application
}

if (require.main === module) {
  run(process)
}
