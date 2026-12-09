import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

/** The shipped topics file with no fixed item (task 8.6), whose APIs are public services that a spec does not call; its path in `folder`. */
function topicsWithoutFixedItems(folder: string): string {
  const shipped = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', 'topics.json'), 'utf8')) as {
    topics: Record<string, unknown>[]
  }
  const file = join(folder, 'topics.json')
  const withoutFixedItems = shipped.topics.map((topic) =>
    Object.fromEntries(Object.entries(topic).filter(([key]) => key !== 'fixedItems'))
  )
  writeFileSync(file, JSON.stringify({ topics: withoutFixedItems }))
  return file
}

/** The template the bot ships, as `POST_TEMPLATE_FILE` names it. */
export const SHIPPED_TEMPLATE = 'config/post-template.json'

/**
 * The shipped template with the fallback as fixed words in its generated line (task 6.14), so that a spec of another flow queues no answer for
 * it; its path in `folder`.
 */
function templateWithoutPrompt(folder: string): string {
  const shipped = JSON.parse(readFileSync(join(PACKAGE_ROOT, SHIPPED_TEMPLATE), 'utf8')) as {
    footer: { text: string; style: string; fallback?: string }[]
  }
  const file = join(folder, 'post-template.json')
  const footer = shipped.footer.map(({ text, style, fallback }) => ({
    text: text.replace('{generated}', fallback ?? ''),
    style
  }))
  writeFileSync(file, JSON.stringify({ ...shipped, footer }))
  return file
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
  /**
   * Starts the built process; changes replace variables of the environment. The topics file is the shipped one without its fixed items,
   * and the template the shipped one without its prompt, unless the changes name others. Every process still running is stopped after the test.
   */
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
  let folder: string | undefined
  let topicsFile = ''
  let templateFile = ''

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
    folder = mkdtempSync(join(tmpdir(), 'news-bot-e2e-world-'))
    topicsFile = topicsWithoutFixedItems(folder)
    templateFile = templateWithoutPrompt(folder)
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
    if (folder !== undefined) {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  return {
    telegram,
    tavily,
    gemini,
    db,
    environment,
    startBot: (options = {}) => {
      const bot = BotProcess.start({
        environment: {
          ...environment(),
          TOPICS_FILE: topicsFile,
          POST_TEMPLATE_FILE: templateFile,
          ...options.changes
        },
        ...(options.clockStart ? { clockStart: options.clockStart } : {})
      })
      started.push(bot)
      return bot
    }
  }
}
