import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { PACKAGE_ROOT } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of a fixed item filled from a search (task 8.7): a scheduled run whose topics file gives the armed forces' topic the day's losses
// of the enemy, read by the model from the item's own search, fills that topic's first line and links it to the chosen result; when no
// result gives the item, the post goes out without that line and the run records why.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNEL = '@first_channel'
const LOSSES = {
  kind: 'search',
  id: 'enemy-losses',
  emoji: '⚔️',
  text: 'Втрати ворога за добу: {PEOPLE} осіб',
  subject: ['втрати ворога за добу'],
  query: 'Генштаб втрати ворога за добу',
  description:
    'the losses of the enemy in the last day, as the General Staff of the Armed Forces of Ukraine gives them',
  sources: ['tavily'],
  fields: [
    {
      name: 'PEOPLE',
      type: 'number',
      description: 'the people the enemy lost in the last day',
      min: 0,
      max: 10000,
      highlight: 'number'
    }
  ]
}
const LOSSES_LINE =
  '⚔️ Втрати ворога за добу: <code>1150</code> осіб · ' +
  '<a href="https://news6.example.ua/2026/12/02/losses">news6.example.ua</a>'

describe('a fixed item filled from a search', () => {
  const world = useE2eWorld()
  let folder: string
  let changes: Record<string, string>

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'news-bot-fixed-search-'))
    const read = (file: string): { [key: string]: unknown[] } =>
      JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', file), 'utf8')) as { [key: string]: unknown[] }
    // The shipped topics with no item of an API and the losses on the armed forces' topic, and one more search a run for Tavily
    const topics = read('topics.json')
    topics['topics'] = (topics['topics'] as { id: string }[]).map((topic) => ({
      ...topic,
      fixedItems: topic.id === 'armed-forces' ? [LOSSES] : []
    }))
    const sources = read('sources.json')
    sources['sources'] = (sources['sources'] as { id: string; searchesPerRun?: number }[]).map((source) =>
      source.id === 'tavily' ? { ...source, searchesPerRun: SEARCHES + 1 } : source
    )
    writeFileSync(join(folder, 'topics.json'), JSON.stringify(topics))
    writeFileSync(join(folder, 'sources.json'), JSON.stringify(sources))
    changes = {
      SEARCH_SCHEDULE: '07:00',
      TELEGRAM_CHANNELS: CHANNEL,
      TOPICS_FILE: join(folder, 'topics.json'),
      SOURCES_FILE: join(folder, 'sources.json')
    }
  })

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  // The item's search and its request to the model come first, before the run's own searches and requests
  const queueRun = (filling: string): void => {
    world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-fixed-item.json' })
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: filling })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
  }

  const postText = (): string =>
    String(
      world.telegram.calls(TelegramMethod.SendMessage).find((call) => call.token.startsWith('123456789:'))?.params[
        'text'
      ]
    )

  it('starts the armed forces’ topic with the losses the model read from the search, linked to the result it chose', async () => {
    queueRun('gemini/generate-content-fixed-item.json')

    const bot = world.startBot({ clockStart: FIRST_TICK, changes })
    await bot.waitForLog('a post was published', 30000)

    expect(postText()).toContain(`<b>🛡 ЗСУ, озброєння та допомога</b>\n<blockquote expandable>${LOSSES_LINE}`)
    const [search] = world.tavily.requestsOf(TavilyRoute.Search)
    expect(JSON.stringify(search?.body)).toContain(LOSSES.query)
    const [filling, selection] = world.gemini.requestsOf(GeminiRoute.GenerateContent)
    expect(JSON.stringify(filling?.body)).toContain('Генштаб: втрати ворога за добу')
    expect(JSON.stringify(filling?.body)).not.toContain('news6.example.ua/2026')
    expect(JSON.stringify(selection?.body)).toContain('fixed:enemy-losses')
    const [run] = await world.db().collection('search_runs').find({}).toArray()
    expect(run?.['fixedItems']).toEqual([expect.objectContaining({ id: 'enemy-losses', topicId: 'armed-forces' })])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('publishes the post without the line when no result gives the item, and records why', async () => {
    queueRun('gemini/generate-content-fixed-item-none.json')

    const bot = world.startBot({ clockStart: FIRST_TICK, changes })
    const leftOut = await bot.waitForLog('a fixed item was left out', 30000)
    await bot.waitForLog('a post was published', 30000)

    expect(leftOut).toMatchObject({ fixedItem: 'enemy-losses', reason: 'no result of the search gives it' })
    expect(postText()).not.toContain('Втрати ворога')
    const [run] = await world.db().collection('search_runs').find({}).toArray()
    expect(run?.['failedFixedItems']).toEqual([{ itemId: 'enemy-losses', reason: 'no result of the search gives it' }])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })
})
