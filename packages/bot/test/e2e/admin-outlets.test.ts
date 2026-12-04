import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the outlets the runs find (task 8.5): a run whose model keeps news adds their outlets (kept in one run here, the file's
// threshold), tells the admin chat, and lists them in /outlets; the next run prefers the owner's outlets and the active ones in Tavily's
// search, and an outlet switched off by /outlet off is left out of it. The feeds are not looked for: the outlets of the fixture are not real.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// No time of the schedule comes during the spec
const CLOCK_START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

describe('the outlets the runs find, in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''
  let folder: string
  let sourcesFile: string

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'news-bot-outlets-'))
    sourcesFile = join(folder, 'sources.json')
    writeFileSync(
      sourcesFile,
      JSON.stringify({
        sources: [
          {
            id: 'tavily',
            kind: 'tavily',
            enabled: true,
            maxCandidates: 240,
            searchesPerRun: 12,
            domains: ['pravda.com.ua']
          }
        ],
        outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: false }
      })
    )
  })

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  const messagesTo = (chatId: number): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === chatId)
      .map((call) => String(call.params['text']))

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
    await world.telegram.waitForCall(() => messagesTo(ADMINISTRATOR).length >= total, ANSWER_WAIT_MS)
    return messagesTo(ADMINISTRATOR)[total - 1] ?? ''
  }

  it('adds the outlets of the news a run kept, tells the admin chat, and leaves one switched off out of the next run', async () => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    // The news of the fixture is of 1 December, 10:00–13:00 UTC: a window of 48 hours holds it
    const bot = world.startBot({
      clockStart: CLOCK_START,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48', SOURCES_FILE: sourcesFile }
    })
    await bot.waitForLog('admin bot polling')

    await ask('/run', 2)
    await world.telegram.waitForCall(() => messagesTo(ADMIN_CHAT).length >= 1, ANSWER_WAIT_MS)
    expect(messagesTo(ADMIN_CHAT)).toEqual([
      'Запуски знайшли нові видання (3): news1.example.ua, news2.example.ua, news5.example.ua. Вони вже використовуються для пошуку; /outlet off <домен> — прибрати одне.'
    ])
    const firstRun = world.tavily.requestsOf(TavilyRoute.Search)
    expect(firstRun[0]?.body).toMatchObject({ include_domains: ['pravda.com.ua'], include_domains_mode: 'prefer' })

    expect(await ask('/outlets', 3)).toContain(
      'news5.example.ua — використовується; залишено в 1 запусках; теми: mobilisation;'
    )
    expect(await ask('/outlet off news2.example.ua', 4)).toBe(
      'Видання news2.example.ua тепер вимкнено. Діє з наступного запуску.'
    )

    await ask('/run', 6)
    const secondRun = world.tavily.requestsOf(TavilyRoute.Search).slice(firstRun.length)
    expect(secondRun).toHaveLength(SEARCHES)
    expect(secondRun[0]?.body).toMatchObject({
      include_domains: ['pravda.com.ua', 'news1.example.ua', 'news5.example.ua'],
      include_domains_mode: 'prefer'
    })
    expect(await world.db().collection('outlets').countDocuments({ state: 'off' })).toBe(1)
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
