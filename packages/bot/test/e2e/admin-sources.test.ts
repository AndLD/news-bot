import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { PACKAGE_ROOT, type BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'

// The spec of the sources of the search (task 8.1): a run asks every enabled source of the sources file, takes a link once with every source
// that found it, and shows what each source found in /breakdown; a source switched off from the admin bot is left out of the next run, and
// /source reset brings the file's state back. The two fake sources are two Tavily sources of the same stub.
const PLACEMENTS = (
  JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', 'search-criteria.json'), 'utf8')) as { include: unknown[] }
).include.length
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// No time of the schedule comes during the spec
const CLOCK_START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

const source = (id: string): object => ({ id, kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12 })

describe('the sources of the search in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''
  let folder: string
  let sourcesFile: string

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'news-bot-sources-'))
    sourcesFile = join(folder, 'sources.json')
    writeFileSync(sourcesFile, JSON.stringify({ sources: [source('tavily'), source('second')], blocked: [] }))
  })

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  const queueRun = (searches: number): void => {
    for (let search = 0; search < searches; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
  }

  const answers = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === ADMINISTRATOR)
      .map((call) => String(call.params['text']))

  /** Sends a command and waits until the admin bot has given this many answers; the last one. */
  const ask = async (text: string, total: number): Promise<string> => {
    world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: 1,
        date: 1,
        from: { id: ADMINISTRATOR, is_bot: false, first_name: 'Person' },
        chat: { id: ADMINISTRATOR, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
      }
    })
    await world.telegram.waitForCall(() => answers().length >= total, ANSWER_WAIT_MS)
    return answers()[total - 1] ?? ''
  }

  // The news of the fixture is of 1 December, 10:00–13:00 UTC: a window of 48 hours holds it
  const startBot = async (): Promise<BotProcess> => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({
      clockStart: CLOCK_START,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48', SOURCES_FILE: sourcesFile }
    })
    await bot.waitForLog('admin bot polling')
    return bot
  }

  const foundByOf = async (collection: string): Promise<string[]> =>
    (await world.db().collection(collection).find({}).toArray()).map((document) =>
      (document['foundBy'] as string[]).join('+')
    )

  it('asks every enabled source and takes a link once, with every source that found it', async () => {
    queueRun(2 * PLACEMENTS)
    const bot = await startBot()

    const finished = await ask('/run', 2)
    const [, found] = /Знайдено новин: (\d+), взято: 2\./.exec(finished) ?? []
    expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(2 * PLACEMENTS)
    expect(new Set(await foundByOf('candidates'))).toEqual(new Set(['tavily+second']))
    expect(await foundByOf('news_items')).toEqual(['tavily+second', 'tavily+second'])

    const breakdown = await ask('/breakdown', 3)
    expect(breakdown).toContain(`Разом\nЗнайдено: ${String(found)}, `)
    expect(breakdown).toContain(`Знайшли джерела: tavily ${String(found)}, second ${String(found)}`)
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('leaves a source switched off from the admin bot out of the next run, and brings the file’s state back on reset', async () => {
    queueRun(PLACEMENTS)
    const bot = await startBot()

    expect(await ask('/source off second', 1)).toContain('Джерело second тепер вимкнено.')
    expect(await ask('/sources', 2)).toContain('second (tavily) — вимкнено в адмін-боті')
    await ask('/run', 4)
    expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(PLACEMENTS)
    expect(new Set(await foundByOf('candidates'))).toEqual(new Set(['tavily']))
    expect(await ask('/breakdown', 5)).not.toContain('second')

    expect(await ask('/source reset second', 6)).toBe('Стан джерела second знову з файлу джерел: увімкнено.')
    expect(
      await world
        .db()
        .collection('settings')
        .countDocuments({ id: /^source:/ })
    ).toBe(0)
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
