import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import type { BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the candidates of a run and its breakdown (issue I-11): a run started with /run records every candidate it found, /runs shows the
// run's id, and /breakdown, of the last run or of that id, shows by topic what became of the candidates, with totals that match the run's counts
// and add up; /breakdown help explains each count (task 6.15).
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// No time of the schedule comes during the spec
const CLOCK_START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

describe('the breakdown of a run in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  const queueRun = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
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

  /** Sends a command and waits until the admin bot has given this many answers. */
  const ask = async (text: string, total: number): Promise<string[]> => {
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
    return answers()
  }

  // The news of the fixture is of 1 December, 10:00–13:00 UTC: a window of 48 hours holds it
  const startBot = async (): Promise<BotProcess> => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({
      clockStart: CLOCK_START,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48' }
    })
    await bot.waitForLog('admin bot polling')
    return bot
  }

  it('records the candidates of a run and shows its breakdown by topic, of the last run and of its id', async () => {
    queueRun()
    const bot = await startBot()

    const [, finished] = await ask('/run', 2)
    const [, found, taken] = /Знайдено новин: (\d+), взято: (\d+)\./.exec(finished ?? '') ?? []
    expect(Number(taken)).toBe(2)
    const run = await world.db().collection('search_runs').findOne({})
    const runId = String(run?.['id'])
    const candidates = world.db().collection('candidates')
    expect(await candidates.countDocuments({ runId })).toBe(Number(found))
    expect(await candidates.countDocuments({ runId, fate: 'taken' })).toBe(2)
    expect(await world.db().collection('news_items').countDocuments()).toBe(2)

    expect((await ask('/runs', 3))[2]).toContain(`Код: ${runId}`)

    const breakdown = (await ask('/breakdown', 4))[3] ?? ''
    expect(breakdown).toContain(`Розбір запуску ${runId}`)
    expect(breakdown).toContain('Тема «')
    expect(breakdown).toMatch(
      new RegExp(
        `Разом\\nЗнайдено: ${String(found)}, .*, Взято: 2\\nЗнайшли джерела: tavily ${String(found)}\\n\\nЩо означають ці числа — /breakdown help$`
      )
    )
    // The counts of a run that succeeded add up (task 6.15)
    const total = breakdown.slice(breakdown.indexOf('Разом\n'))
    const countOf = (name: string): number => Number(new RegExp(`${name}: (\\d+)`).exec(total)?.[1])
    expect(
      countOf('Повторні посилання') + countOf('Не за темами') + countOf('Виключені теми') + countOf('Пройшли відбір')
    ).toBe(countOf('Знайдено'))
    expect(countOf('Повтори подій') + countOf('Взято')).toBe(countOf('Пройшли відбір'))
    expect(countOf('Виключені теми')).toBeGreaterThan(0)

    expect((await ask(`/breakdown ${runId}`, 5))[4]).toBe(breakdown)
    expect((await ask('/breakdown missing-run', 6))[5]).toBe('Запуску з кодом missing-run немає. Коди — у /runs.')
    const help = (await ask('/breakdown help', 7))[6] ?? ''
    expect(help).toContain('Виключені теми — ')
    expect(help).toContain('«Обстріли та тривоги», «Фронт і бойові дії», «Локальний шум і дрібниці»')
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
