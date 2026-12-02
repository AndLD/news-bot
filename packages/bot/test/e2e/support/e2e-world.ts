import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Db } from 'mongodb'

import { connectionString, useTestDatabase, workerDatabaseName } from '../../integration/support/test-database'
import {
  createGeminiStub,
  createTavilyStub,
  type GeminiRoute,
  type ReplayStub,
  type TavilyRoute
} from '../../support/stubs/replay-stub'
import { TelegramStub } from '../../support/stubs/telegram-stub'
import { BotProcess, PACKAGE_ROOT } from './bot-process'

/** The example environment of the repository: the process of a spec starts from its values, as the phase's exit criteria ask. */
const ENV_EXAMPLE = join(PACKAGE_ROOT, '..', '..', '.env.example')
const ASSIGNMENT = /^([A-Z][A-Z0-9_]*)=(.*)$/

/** Reads the variables of `.env.example`, skipping its comments and blank lines. */
export function readEnvExample(path = ENV_EXAMPLE): Record<string, string> {
  return Object.fromEntries(
    readFileSync(path, 'utf8')
      .split('\n')
      .map((line) => ASSIGNMENT.exec(line.trim()))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match): [string, string] => [match[1] ?? '', match[2] ?? ''])
  )
}

/** The world of an end-to-end spec: the stub servers, the database of the worker, and the processes the spec starts. */
export interface E2eWorld {
  readonly telegram: TelegramStub
  readonly tavily: ReplayStub<TavilyRoute>
  readonly gemini: ReplayStub<GeminiRoute>
  /** The database the process uses, for the spec to seed and to read. */
  db(): Db
  /** The environment the process starts with: `.env.example`, pointed at the stubs and the database of the worker. */
  environment(): Record<string, string>
  /** Starts the built process; changes replace variables of the environment. Every process still running is stopped after the test. */
  startBot(options?: { readonly changes?: Readonly<Record<string, string>>; readonly clockStart?: Date }): BotProcess
}

/**
 * Sets up the world of an end-to-end spec: call it at the top of a spec file. The stubs listen for the whole file and forget their requests
 * after each test; the database is emptied after each test; a process a test left running is killed after it.
 */
export function useE2eWorld(): E2eWorld {
  const telegram = new TelegramStub()
  const tavily = createTavilyStub()
  const gemini = createGeminiStub()
  const db = useTestDatabase()
  const started: BotProcess[] = []

  const environment = (): Record<string, string> => {
    const uri = new URL(connectionString())
    uri.pathname = `/${workerDatabaseName()}`
    uri.searchParams.set('directConnection', 'true')
    return {
      ...readEnvExample(),
      TELEGRAM_API_URL: telegram.url,
      TAVILY_API_URL: tavily.url,
      GEMINI_API_URL: gemini.url,
      MONGODB_URI: uri.toString()
    }
  }

  beforeAll(async () => {
    await Promise.all([telegram.start(), tavily.start(), gemini.start()])
  })

  afterEach(async () => {
    await Promise.all(started.splice(0).map((bot) => bot.stop('SIGKILL')))
    for (const stub of [telegram, tavily, gemini]) {
      stub.clearRequests()
    }
  })

  afterAll(async () => {
    await Promise.all([telegram.stop(), tavily.stop(), gemini.stop()])
  })

  return {
    telegram,
    tavily,
    gemini,
    db,
    environment,
    startBot: (options = {}) => {
      const bot = BotProcess.start({
        environment: { ...environment(), ...options.changes },
        ...(options.clockStart ? { clockStart: options.clockStart } : {})
      })
      started.push(bot)
      return bot
    }
  }
}
