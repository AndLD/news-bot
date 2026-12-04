import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { PACKAGE_ROOT, type BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'

// The spec of the pause, the resume and the run now in the admin bot (task 6.5): with the schedule paused, a time of the schedule passes with
// no run, and the pause outlives a restart of the process; /resume brings the next time back, and it publishes; /run publishes a post at once,
// while the schedule is paused, answers when it starts and when it ends, and the run is stored and shown as manual.
const PLACEMENTS = (
  JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', 'search-criteria.json'), 'utf8')) as { include: unknown[] }
).include.length
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// A few seconds before a time of the schedule, enough for the process to start and the command to be answered before it
const MORNING = new Date('2026-12-02T04:59:48Z')
const AFTERNOON = new Date('2026-12-02T13:59:48Z')
const TICK_WAIT_MS = 40000
// The first test waits for two times of the schedule, one in each process
const TWO_TICKS_TIMEOUT_MS = 120000

describe('the pause, the resume and the run now in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  const queueRun = (): void => {
    for (let placement = 0; placement < PLACEMENTS; placement++) {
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

  /** Sends a command and waits until the admin bot has given this many answers since the stub was last cleared. */
  const ask = async (text: string, total: number): Promise<string[]> => {
    world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: 1,
        date: 1,
        from: { id: ADMINISTRATOR, is_bot: false, first_name: 'Person' },
        chat: { id: ADMINISTRATOR, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.length }]
      }
    })
    await world.telegram.waitForCall(() => answers().length >= total, TICK_WAIT_MS)
    return answers()
  }

  // The news of the fixture is of 1 December, 10:00–13:00 UTC: a window of 48 hours holds it at either time of the spec
  const startBot = async (clockStart: Date, schedule: string): Promise<BotProcess> => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({ clockStart, changes: { SEARCH_SCHEDULE: schedule, LOOK_BACK_HOURS: '48' } })
    await bot.waitForLog('admin bot polling')
    return bot
  }

  it(
    'skips a time of the schedule while paused, keeps the pause over a restart, and runs again once resumed',
    async () => {
      const morning = await startBot(MORNING, '07:00')
      expect(await ask('/pause', 1)).toEqual([
        'Пошук за розкладом призупинено. Запуск, що вже триває, завершиться. Відновити — /resume, запустити зараз — /run.'
      ])
      await morning.waitForLog('the schedule is paused, so this tick is skipped', TICK_WAIT_MS)
      expect(world.tavily.requestsOf(TavilyRoute.Search)).toHaveLength(0)
      expect(await morning.stop('SIGTERM')).toEqual({ code: 0, signal: null })
      expect(await world.db().collection('search_runs').countDocuments()).toBe(0)

      world.telegram.clearRequests()
      queueRun()
      const afternoon = await startBot(AFTERNOON, '16:00')
      // The restarted process read the pause from the store: the resume changes the state
      expect(await ask('/resume', 1)).toEqual(['Пошук за розкладом відновлено.'])
      await afternoon.waitForLog('a post was published', TICK_WAIT_MS)
      expect(await world.db().collection('search_runs').findOne({})).toMatchObject({
        trigger: 'scheduled',
        outcome: 'succeeded'
      })
      expect(await afternoon.stop('SIGTERM')).toEqual({ code: 0, signal: null })
      expect(afternoon.stderr).toBe('')
    },
    TWO_TICKS_TIMEOUT_MS
  )

  it('publishes a post at once with /run while the schedule is paused, and answers when it starts and when it ends', async () => {
    queueRun()
    // No time of the schedule comes during the spec
    const bot = await startBot(MORNING, '16:00')
    await ask('/pause', 1)

    expect(await ask('/run', 3)).toEqual([
      expect.stringContaining('призупинено'),
      'Пошук запущено. Напишу, коли він завершиться.',
      expect.stringMatching(
        /^Пошук завершено\. Знайдено новин: \d+, взято: 2\.\nОпубліковано допис [A-Z0-9]+, новин у ньому: 2\.$/
      )
    ])

    const post = await world.db().collection('posts').findOne({})
    expect(post).toMatchObject({ state: 'published' })
    expect(answers()[2]).toContain(String(post?.['id']))
    const channelPosts = world.telegram.calls(TelegramMethod.SendMessage).filter((call) => call.token !== adminToken())
    expect(channelPosts.length).toBeGreaterThan(0)
    expect(await world.db().collection('search_runs').findOne({})).toMatchObject({
      trigger: 'manual',
      outcome: 'succeeded'
    })

    const [, , , runs] = await ask('/runs', 4)
    expect(runs).toContain('— успішно (вручну)')
    expect(runs).toContain(`Допис: ${String(post?.['id'])}`)
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
