import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { useE2eWorld } from './support/e2e-world'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { SEARCHES } from './support/searches'

// The spec of a scheduled search run (task 3.8): the built process, started a few seconds before a time of the schedule, searches Tavily,
// selects and deduplicates with Gemini, stores the news items and records the run in MongoDB; a failed run is recorded with its error and the
// next run covers its window; the post of the items is the spec of a scheduled digest. The services are the stub servers; the clock of the
// process is controlled.

const FOUND = SEARCHES * 5
const SEARCH_FIXTURE = 'tavily/search-run.json'
// 07:00 in Kyiv (UTC+2 in winter) is 05:00 UTC; the process starts five seconds before it
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const SECOND_TICK = new Date('2026-12-02T13:59:55Z')
const FIRST_RUN_AT = new Date('2026-12-02T05:00:00Z')
const SECOND_RUN_AT = new Date('2026-12-02T14:00:00Z')
const PREVIOUS_RUN_END = new Date('2026-12-01T06:00:00Z')

/** A run starts when its tick fires, a few milliseconds after the time of the schedule: its window ends then, never before the time. */
function expectWindowEnd(run: unknown, scheduledAt: Date): void {
  const to = (run as { timeWindow: { to: Date } }).timeWindow.to.getTime()
  expect(to).toBeGreaterThanOrEqual(scheduledAt.getTime())
  expect(to - scheduledAt.getTime()).toBeLessThan(5000)
}

describe('a scheduled search run', () => {
  const world = useE2eWorld()

  const queueSearches = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: SEARCH_FIXTURE })
    }
  }

  const seedPreviousRun = (): Promise<unknown> =>
    world
      .db()
      .collection('search_runs')
      .insertOne({
        id: 'previous-run',
        startedAt: PREVIOUS_RUN_END,
        timeWindow: { from: new Date('2026-11-30T06:00:00Z'), to: PREVIOUS_RUN_END },
        outcome: 'succeeded',
        finishedAt: PREVIOUS_RUN_END,
        counts: { found: 0, taken: 0 }
      })

  it('stores the news items of the fixture, leaving out the excluded, the out of scope and the duplicates, and records the run', async () => {
    await seedPreviousRun()
    queueSearches()
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })

    const bot = world.startBot({ clockStart: FIRST_TICK, changes: { SEARCH_SCHEDULE: '07:00' } })
    const finished = await bot.waitForLog('a search run finished', 30000)

    expect(finished).toMatchObject({ outcome: 'succeeded', counts: { found: FOUND, taken: 2 } })
    expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(SEARCHES)
    // The selection, the grouping by event, and the writing and the language check of the post the run's items make
    expect(world.gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(4)

    const items = await world
      .db()
      .collection('news_items')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(items.map((item) => String(item['link'])).sort()).toEqual([
      'https://news1.example.ua/2026/12/01/story-1',
      'https://news5.example.ua/2026/12/01/story-5'
    ])
    expect(items.find((item) => item['importance'] === 5)).toMatchObject({
      title: 'Новий порядок військового обліку',
      placement: { topicId: 'mobilisation' },
      state: 'listed'
    })
    const runs = await world
      .db()
      .collection('search_runs')
      .find({ id: { $ne: 'previous-run' } })
      .toArray()
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({
      outcome: 'succeeded',
      counts: { found: FOUND, taken: 2 },
      timeWindow: { from: PREVIOUS_RUN_END }
    })
    expectWindowEnd(runs[0], FIRST_RUN_AT)
    expect(items.every((item) => item['runId'] === runs[0]?.['id'])).toBe(true)

    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.messages().at(-1)).toBe('stopped')
    expect(bot.stderr).toBe('')
  })

  it('tries the selection again after Gemini answers that the model is overloaded, and the run succeeds', async () => {
    await seedPreviousRun()
    queueSearches()
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      status: 503,
      body: { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })

    const bot = world.startBot({ clockStart: FIRST_TICK, changes: { SEARCH_SCHEDULE: '07:00' } })
    const finished = await bot.waitForLog('a search run finished', 30000)

    expect(finished).toMatchObject({ outcome: 'succeeded', counts: { found: FOUND, taken: 2 } })
    // The overloaded try, then the selection, the grouping by event, the writing of the post and the language check
    expect(world.gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(5)
    expect(await world.db().collection('news_items').countDocuments()).toBe(2)
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })

  const adminMessages = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === world.environment()['ADMIN_BOT_TOKEN'])
      .map((call) => String(call.params['text']))

  it('records a failed run with its error and tells the admin chat once, and the next run covers its window and is told', async () => {
    await seedPreviousRun()
    // A failure that is not transient: a server error would be tried again (I-6)
    world.tavily.queueReply(TavilyRoute.Search, { status: 400, body: { detail: { error: 'Bad request' } } })

    const first = world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', LOOK_BACK_HOURS: '48' }
    })
    await first.waitForLog('a search run failed', 30000)
    await first.waitForLog('a search run finished', 30000)
    expect(await first.stop('SIGTERM')).toEqual({ code: 0, signal: null })

    const failed = await world.db().collection('search_runs').findOne({ outcome: 'failed' })
    expect(failed).toMatchObject({ timeWindow: { from: PREVIOUS_RUN_END } })
    expectWindowEnd(failed, FIRST_RUN_AT)
    expect(String(failed?.['error'])).not.toBe('')
    expect(await world.db().collection('news_items').countDocuments()).toBe(0)
    // The admin chat is told of the failure, once (task 6.16)
    expect(adminMessages()).toEqual([
      `Пошук за розкладом (02.12, 07:00) не вдався, допис не опубліковано: ${String(failed?.['error']).slice(0, 200)}\nНевдалих запусків за розкладом поспіль: 1.`
    ])
    world.telegram.clearRequests()

    queueSearches()
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
    const second = world.startBot({
      clockStart: SECOND_TICK,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48' }
    })
    await second.waitForLog('a search run finished', 30000)
    await second.stop('SIGTERM')

    const succeeded = await world
      .db()
      .collection('search_runs')
      .findOne({ outcome: 'succeeded', id: { $ne: 'previous-run' } })
    expect(succeeded).toMatchObject({
      counts: { found: FOUND, taken: 2 },
      timeWindow: { from: PREVIOUS_RUN_END }
    })
    expectWindowEnd(succeeded, SECOND_RUN_AT)
    expect(await world.db().collection('news_items').countDocuments()).toBe(2)
    // The restart did not forget the failed run, which the stored runs hold
    expect(adminMessages()).toEqual([
      'Пошук за розкладом знову працює: запуск 02.12, 16:00 вдався. Невдалих запусків поспіль перед ним: 1.'
    ])
  })
})
