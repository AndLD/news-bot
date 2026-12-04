import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { PACKAGE_ROOT, type BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'

// The spec of the times of the schedule in the admin bot (task 6.9): /schedule sets a time just ahead, which the running process arms without a
// restart, and a run starts and publishes at it; /schedule reset brings SEARCH_SCHEDULE back, and /schedule shows it.
const PLACEMENTS = (
  JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', 'search-criteria.json'), 'utf8')) as { include: unknown[] }
).include.length
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// 06:59:45 in Kyiv: the process starts and the command is answered before 07:00, the time the spec sets
const BEFORE_SEVEN = new Date('2026-12-02T04:59:45Z')
const TICK_WAIT_MS = 40000
const SPEC_TIMEOUT_MS = 60000

describe('the times of the schedule in the admin bot', () => {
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
    await world.telegram.waitForCall(() => answers().length >= total, TICK_WAIT_MS)
    return answers()
  }

  // The news of the fixture is of 1 December, 10:00–13:00 UTC: a window of 48 hours holds it
  const startBot = async (): Promise<BotProcess> => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({
      clockStart: BEFORE_SEVEN,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48' }
    })
    await bot.waitForLog('admin bot polling')
    return bot
  }

  it(
    'starts a run at a time set with /schedule, without a restart, and brings SEARCH_SCHEDULE back with reset',
    async () => {
      queueRun()
      const bot = await startBot()

      expect(await ask('/schedule 07:00', 1)).toEqual([
        'Новий час пошуку (київський час): 07:00. Діє одразу; запуск, що вже триває, завершиться.'
      ])
      await bot.waitForLog('a post was published', TICK_WAIT_MS)
      expect(await world.db().collection('search_runs').findOne({})).toMatchObject({
        trigger: 'scheduled',
        outcome: 'succeeded'
      })

      const [, shown] = await ask('/schedule', 2)
      expect(shown).toContain('(київський час): 07:00.')
      expect(shown).toContain('Час задано в адмін-боті.')

      const reset = (await ask('/schedule reset', 3))[2]
      const current = (await ask('/schedule', 4))[3]
      expect(reset).toBe('Час пошуку знову з файлу середовища: 16:00.')
      expect(current).toContain('(київський час): 16:00.')
      expect(current).toContain('Час — із файлу середовища (SEARCH_SCHEDULE).')
      expect(await world.db().collection('settings').countDocuments({ id: 'schedule-times' })).toBe(0)

      expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
      expect(bot.stderr).toBe('')
    },
    SPEC_TIMEOUT_MS
  )
})
