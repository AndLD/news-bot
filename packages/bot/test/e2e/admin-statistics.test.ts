import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The spec of the statistics in the admin bot (task 5.5, the exit criteria of phase 5): the built process answers each statistics command of a
// member of the admin chat from a seeded store, in Ukrainian, and answers a person outside the admin chat nothing.
const NOW = new Date('2026-12-03T10:00:00Z')
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
const STRANGER = 999
const FIRST = { network: 'telegram', address: '@first_channel' }
const SECOND = { network: 'telegram', address: '@second_channel' }
const window = { from: new Date('2026-12-02T05:00:00Z'), to: new Date('2026-12-03T05:00:00Z') }

describe('the statistics in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  const seed = async (): Promise<void> => {
    const at = (iso: string): Date => new Date(iso)
    const post = (
      id: string,
      runId: string,
      composedAt: string,
      extra: Record<string, unknown>
    ): Record<string, unknown> => ({
      id,
      runId,
      listedItemIds: ['a'],
      skippedItemIds: [],
      composedAt: at(composedAt),
      ...extra
    })
    await world
      .db()
      .collection('search_runs')
      .insertMany([
        {
          id: 'r1',
          startedAt: at('2026-12-03T05:00:00Z'),
          timeWindow: window,
          outcome: 'succeeded',
          finishedAt: at('2026-12-03T05:01:00Z'),
          counts: { found: 10, taken: 4 }
        },
        {
          id: 'r2',
          startedAt: at('2026-12-02T05:00:00Z'),
          timeWindow: window,
          outcome: 'failed',
          finishedAt: at('2026-12-02T05:01:00Z'),
          counts: { found: 0, taken: 0 },
          error: 'Tavily is down'
        }
      ])
    await world
      .db()
      .collection('posts')
      .insertMany([
        post('PST111', 'r1', '2026-12-03T05:01:00Z', {
          listedItemIds: ['a', 'b', 'c'],
          skippedItemIds: ['d'],
          state: 'published',
          publishedAt: at('2026-12-03T05:02:00Z'),
          messages: [{ channel: FIRST, messageIds: ['1'] }],
          missed: [{ channel: SECOND, reason: 'Forbidden', messageIds: [] }]
        }),
        post('PST333', 'r3', '2026-12-02T05:01:00Z', {
          state: 'rejected',
          rejectedAt: at('2026-12-02T05:02:00Z'),
          rejectionReason: 'the language check failed'
        }),
        post('PST222', 'r4', '2026-11-20T05:01:00Z', {
          listedItemIds: ['x', 'y'],
          state: 'deleted',
          publishedAt: at('2026-11-20T05:02:00Z'),
          deletedAt: at('2026-11-24T05:00:00Z'),
          messages: [
            { channel: FIRST, messageIds: ['5'] },
            { channel: SECOND, messageIds: ['6'] }
          ]
        })
      ])
  }

  /** Sends a command as a person and returns the texts the admin bot sent to them, once it has answered or the next update was read. */
  const ask = async (userId: number, text: string): Promise<string[]> => {
    world.telegram.clearRequests()
    const updateId = world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: userId,
        date: 1,
        from: { id: userId, is_bot: false, first_name: 'Person' },
        chat: { id: userId, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.length }]
      }
    })
    await world.telegram.waitForCall(
      (call) =>
        call.token === adminToken() &&
        call.method === TelegramMethod.GetUpdates &&
        Number(call.params['offset']) === updateId + 1
    )
    // The answer is sent before the update is confirmed; a handler that waits on the store may still be sending it
    await new Promise((resolve) => setTimeout(resolve, 300))
    return world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === userId)
      .map((call) => String(call.params['text']))
  }

  it('shows each statistic to a member of the admin chat, in Ukrainian', async () => {
    await seed()
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({ clockStart: NOW })
    await bot.waitForLog('admin bot polling')

    const [stats] = await ask(ADMINISTRATOR, '/stats')
    expect(stats).toContain(
      'Сьогодні\nЗнайдено новин: 10\nУ дописах: 3\nПропущено: 1\nДописів опубліковано: 1\nВідхилено: 0\nВидалено: 0'
    )
    expect(stats).toContain(
      'За 7 днів\nЗнайдено новин: 10\nУ дописах: 4\nПропущено: 1\nДописів опубліковано: 1\nВідхилено: 1\nВидалено: 0'
    )
    expect(stats).toContain(
      'За 30 днів\nЗнайдено новин: 10\nУ дописах: 6\nПропущено: 1\nДописів опубліковано: 2\nВідхилено: 1\nВидалено: 1'
    )

    const [runs] = await ask(ADMINISTRATOR, '/runs')
    expect(runs).toContain(
      '1. 03.12, 07:00 — успішно\nКод: r1\nВікно: 02.12, 07:00 – 03.12, 07:00\nЗнайдено: 10, взято: 4\nДопис: PST111'
    )
    expect(runs).toContain('2. 02.12, 07:00 — помилка')
    expect(runs).toContain('Помилка: Tavily is down')

    const [channels] = await ask(ADMINISTRATOR, '/channels')
    expect(channels).toContain('@first_channel — опубліковано: 2, видалено: 1, пропущено: 0')
    expect(channels).toContain('@second_channel — опубліковано: 1, видалено: 1, пропущено: 1')

    const [posts] = await ask(ADMINISTRATOR, '/posts')
    expect(posts?.split('\n').slice(1)).toEqual([
      'PST111 — 03.12, 07:01 — новин: 3 — опубліковано',
      'PST333 — 02.12, 07:01 — новин: 1 — відхилено',
      'PST222 — 20.11, 07:01 — новин: 2 — видалено'
    ])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('answers a stranger and a former member nothing, whatever the command', async () => {
    await seed()
    world.telegram.setChatMember(ADMIN_CHAT, 998, 'left')
    const bot = world.startBot({ clockStart: NOW })
    await bot.waitForLog('admin bot polling')

    for (const text of ['/start', '/help', '/stats', '/runs', '/channels', '/posts']) {
      expect(await ask(STRANGER, text)).toEqual([])
      expect(await ask(998, text)).toEqual([])
    }
    await bot.stop('SIGTERM')
  })
})
