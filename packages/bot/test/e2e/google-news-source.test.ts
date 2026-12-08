import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createGoogleNewsStub, GeminiRoute, GoogleNewsRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of Google News' RSS feed as a source (task 8.2): a scheduled run whose one enabled source is the feed (a stub here) asks it once a
// query for the window's day in the Ukrainian edition, and publishes its items titled without the outlet, each linked to Google's address
// under the outlet's domain. The items mirror the run's Tavily fixture, so the model's fixtures of a run apply.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNEL = '@first_channel'

describe('Google News’ RSS feed as a source of the search', () => {
  const world = useE2eWorld()
  const googleNews = createGoogleNewsStub()
  let folder: string
  let sourcesFile: string

  beforeAll(async () => {
    await googleNews.start()
    folder = mkdtempSync(join(tmpdir(), 'news-bot-google-news-'))
    sourcesFile = join(folder, 'sources.json')
    const source = (id: string, kind: string, enabled: boolean, settings: object): object => ({
      id,
      kind,
      enabled,
      maxCandidates: 240,
      searchesPerRun: 12,
      ...settings
    })
    writeFileSync(
      sourcesFile,
      JSON.stringify({
        sources: [
          source('tavily', 'tavily', false, {}),
          source('google-news', 'google-news-rss', true, {
            edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
            url: `${googleNews.url}/rss/search`,
            requestSpacingMs: 0
          })
        ]
      })
    )
  })

  afterAll(async () => {
    await googleNews.stop()
    rmSync(folder, { recursive: true, force: true })
  })

  it('publishes the feed’s items with Google’s link under the outlet’s domain', async () => {
    for (let search = 0; search < SEARCHES; search++) {
      googleNews.queueReply(GoogleNewsRoute.Search, { fixture: 'google-news/feed-run.xml' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })

    const bot = world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', TELEGRAM_CHANNELS: CHANNEL, SOURCES_FILE: sourcesFile }
    })
    await bot.waitForLog('a post was published', 30000)

    const requests = googleNews.requestsOf(GoogleNewsRoute.Search)
    expect(requests).toHaveLength(SEARCHES)
    const { q, ...edition } = requests[0]?.query ?? {}
    expect(q).toMatch(/ when:1d$/)
    expect(edition).toEqual({ hl: 'uk', gl: 'UA', ceid: 'UA:uk' })
    expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(0)

    const [post] = world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token.startsWith('123456789:'))
    expect(String(post?.params['text'])).toMatch(
      /\n<blockquote expandable>▪️ Новий порядок військового обліку \(12:00\) · <a href="https:\/\/news\.google\.com\/rss\/articles\/CBMiExampleStory5\?oc=5">news5\.example\.ua<\/a><\/blockquote>\n/
    )
    const items = await world.db().collection('news_items').find({}).toArray()
    expect(items.map((item) => `${String(item['source'])} ${(item['foundBy'] as string[]).join('+')}`).sort()).toEqual([
      'news1.example.ua google-news',
      'news5.example.ua google-news'
    ])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
