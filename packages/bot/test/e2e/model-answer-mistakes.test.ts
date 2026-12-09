import { geminiAnswer, GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import type { BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of answers of the model with mistakes (I-29): a few wrong references of the selection and of the grouping by event are corrected and
// the run publishes its post; an answer with too much missing is asked of the second model; and only then the run fails, with the reason.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNEL = '@first_channel'
const ADMIN_CHAT = -1001234567890

const judged = (ref: string, verdict: string, changes: object = {}): object => ({
  ref,
  verdict,
  topicId: null,
  partId: null,
  importance: null,
  excludedGroup: null,
  ...changes
})
const kept = (ref: string, topicId: string): object => judged(ref, 'keep', { topicId, importance: 4 })

// Of the five candidates: one is not judged (a fifth), one is judged twice, and one judgement names no candidate
const SELECTION_WITH_MISTAKES = {
  items: [
    kept('c1', 'economy'),
    kept('c2', 'economy'),
    judged('c3', 'excluded', { excludedGroup: 'Обстріли та тривоги' }),
    kept('c5', 'mobilisation'),
    judged('c5', 'out_of_scope'),
    kept('c99', 'economy')
  ]
}
// An unknown new item, a stored one among the new ones, one stored reference that names none, an item in two events, an event with no new item
const EVENTS_WITH_MISTAKES = {
  events: [
    { refs: ['n1', 'n2', 'n192'], storedRef: 's112' },
    { refs: ['n3', 'n2'], storedRef: 'null' },
    { refs: ['s1'], storedRef: null }
  ]
}
const NOTHING_JUDGED = { items: [] }

describe('a run whose answers of the model have mistakes', () => {
  const world = useE2eWorld()

  const queueSearch = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
  }
  const queueModel = (...answers: unknown[]): void => {
    for (const answer of answers) {
      world.gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    }
  }
  const queuePost = (): void => {
    for (const fixture of ['run-writing-no-summary', 'run-language-ok']) {
      world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: `gemini/generate-content-${fixture}.json` })
    }
  }
  const startAtTick = (changes: Record<string, string> = {}): BotProcess =>
    world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', TELEGRAM_CHANNELS: CHANNEL, ...changes }
    })
  const published = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.params['chat_id'] === CHANNEL)
      .map((call) => String(call.params['text']))

  it('corrects them, publishes the post and records the candidate it could not judge', async () => {
    queueSearch()
    queueModel(SELECTION_WITH_MISTAKES, EVENTS_WITH_MISTAKES)
    queuePost()

    const bot = startAtTick()
    await bot.waitForLog('a post was published', 30000)

    expect(published()).toHaveLength(1)
    expect(published()[0]).toContain('Новий порядок військового обліку')
    expect(bot.logs.find((line) => line['msg'] === 'the selection answer was corrected')).toMatchObject({
      unjudged: 1,
      counts: { repeatedRef: 1, unknownRef: 1, unjudged: 1 }
    })
    expect(bot.logs.find((line) => line['msg'] === 'the answer of the events was corrected')).toMatchObject({
      counts: { unknownStoredRef: 1, unknownRef: 2, repeatedRef: 1, emptyEvent: 1 }
    })
    expect(await world.db().collection('candidates').countDocuments({ fate: 'unjudged' })).toBe(1)
    await bot.stop('SIGTERM')
  })

  it('asks the second model after two answers with too much missing, and publishes the post', async () => {
    queueSearch()
    queueModel(NOTHING_JUDGED, NOTHING_JUDGED, SELECTION_WITH_MISTAKES, EVENTS_WITH_MISTAKES)
    queuePost()

    const bot = startAtTick({ GEMINI_FALLBACK_MODEL: 'second-model' })
    await bot.waitForLog('a post was published', 30000)

    const asked = world.gemini.requestsOf(GeminiRoute.GenerateContent).map(({ path }) => path)
    expect(asked[2]).toContain('second-model')
    expect(asked.filter((path) => path.includes('second-model'))).toHaveLength(1)
    expect(bot.messages()).toContain('no answer of the language model could be used, the second one is asked')
    await bot.stop('SIGTERM')
  })

  it('fails the run with the reason when no answer can be used', async () => {
    queueSearch()
    queueModel(NOTHING_JUDGED, NOTHING_JUDGED)

    const bot = startAtTick({ GEMINI_FALLBACK_MODEL: '', ADMIN_CHAT_ID: String(ADMIN_CHAT) })
    await world.telegram.waitForCall(
      (call) => call.method === TelegramMethod.SendMessage && call.params['chat_id'] === ADMIN_CHAT,
      30000
    )

    const run = await world.db().collection('search_runs').findOne({})
    expect(run?.['error']).toContain('2 answers in a row were not usable')
    expect(run?.['error']).toContain('5 of 5 candidates have no judgement')
    const [notice] = world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.params['chat_id'] === ADMIN_CHAT)
    expect(String(notice?.params['text'])).toContain('candidates have no judgement')
    expect(published()).toHaveLength(0)
    await bot.stop('SIGTERM')
  })
})
