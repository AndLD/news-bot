import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createOutletFeedStub, GeminiRoute, OutletFeedRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The spec of the outlets' own feeds as a source (task 8.3): a scheduled run whose one enabled source is an outlet's feed (a stub here) reads
// the feed once, keeps the items of the window that have a word of a query's terms, and publishes them with the article's own link, found
// by `rss:<domain>`. The items mirror the run's Tavily fixture, each with a word of the economy topic, so the model's fixtures of a run apply.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNEL = '@first_channel'

describe('the outlets’ own feeds as a source of the search', () => {
  const world = useE2eWorld()
  const feed = createOutletFeedStub()
  let folder: string
  let sourcesFile: string

  beforeAll(async () => {
    await feed.start()
    folder = mkdtempSync(join(tmpdir(), 'news-bot-outlet-feeds-'))
    sourcesFile = join(folder, 'sources.json')
    writeFileSync(
      sourcesFile,
      JSON.stringify({
        sources: [
          { id: 'tavily', kind: 'tavily', enabled: false, maxCandidates: 240, searchesPerRun: 12 },
          {
            id: 'rss',
            kind: 'rss',
            enabled: true,
            maxCandidates: 240,
            feeds: [{ domain: 'news.example.ua', url: `${feed.url}/rss/` }]
          }
        ]
      })
    )
  })

  afterAll(async () => {
    await feed.stop()
    rmSync(folder, { recursive: true, force: true })
  })

  it('reads the feed once and publishes its items of the window with the article’s link, found by the outlet’s feed', async () => {
    feed.queueReply(OutletFeedRoute.Rss, { fixture: 'rss/outlet-feed-run.xml' })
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

    expect(feed.requestsOf(OutletFeedRoute.Rss)).toHaveLength(1)
    expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(0)

    const [post] = world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token.startsWith('123456789:'))
    expect(String(post?.params['text'])).toMatch(
      /\n<blockquote expandable>▪️ Новий порядок військового обліку \(12:00\) · <a href="https:\/\/news5\.example\.ua\/2026\/12\/01\/story-5">news5\.example\.ua<\/a><\/blockquote>\n/
    )
    const items = await world.db().collection('news_items').find({}).toArray()
    expect(items.map((item) => `${String(item['source'])} ${(item['foundBy'] as string[]).join('+')}`).sort()).toEqual([
      'news1.example.ua rss:news.example.ua',
      'news5.example.ua rss:news.example.ua'
    ])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
