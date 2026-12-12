import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createOutletFeedStub, FIXTURES, OutletFeedRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The spec of the feeds in the admin bot (task 8.8): /feeds lists the feeds and the outlets with none, /feeds find searches those outlets and
// answers when it ends, and /feeds add and /feeds remove change a feed by hand. The stored outlet's domain is of `.invalid`, which resolves
// nowhere, so its search asks no real site.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
const CLOCK_START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

describe('the feeds in the admin bot', () => {
  const world = useE2eWorld()
  const feed = createOutletFeedStub()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  beforeAll(async () => {
    await feed.start()
  })

  afterAll(async () => {
    await feed.stop()
  })

  const answers = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === ADMINISTRATOR)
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
    await world.telegram.waitForCall(() => answers().length >= total, ANSWER_WAIT_MS)
    return answers()[total - 1] ?? ''
  }

  it('lists the feeds, searches the outlets with none, and adds and removes one by hand', async () => {
    await world
      .db()
      .collection('outlets')
      .insertMany([
        { domain: 'nothing.invalid', state: 'active', topics: ['economy'], keptRuns: 3, addedAt: CLOCK_START },
        // An outlet whose feed is in the sources file: /feeds find leaves it out, so it asks no real site (I-28)
        { domain: 'pravda.com.ua', state: 'active', topics: ['economy'], keptRuns: 3, addedAt: CLOCK_START }
      ])
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({ clockStart: CLOCK_START, changes: { SEARCH_SCHEDULE: '16:00' } })
    await bot.waitForLog('admin bot polling')

    const first = await ask('/feeds', 1)
    expect(first).toContain('pravda.com.ua — з файлу джерел; ще не читали')
    expect(first).toContain('Видання без стрічки:\nnothing.invalid — ще не шукали')

    expect(await ask('/feeds find', 2)).toBe('Шукаю стрічки. Це може тривати кілька хвилин.')
    await world.telegram.waitForCall(() => answers().length >= 3, ANSWER_WAIT_MS)
    expect(answers()[2]).toBe('Перевірено видань: 1. Нових стрічок не знайдено.')

    // The site's cache plugin adds a comment after the end of the feed, which is still one (I-30)
    feed.queueReply(OutletFeedRoute.Rss, {
      status: 200,
      body: `${readFileSync(join(FIXTURES, 'rss/outlet-feed.xml'), 'utf8')}\n<!--\nPerformance optimized by W3 Total Cache.\n-->\n`,
      contentType: 'application/xml; charset=utf-8'
    })
    expect(await ask(`/feeds add ${feed.url}/rss/`, 4)).toMatch(
      /^Стрічку видання 127\.0\.0\.1 додано, новин у ній: 6\./
    )
    const listed = await ask('/feeds', 5)
    expect(listed).toMatch(/127\.0\.0\.1 — додана вручну; відповіла 02\.12, \d\d:\d\d, новин: 6\n/)
    expect(listed).toContain(`${feed.url}/rss/`)
    expect(listed).toContain('nothing.invalid — не знайдено')

    expect(await ask('/feeds remove 127.0.0.1', 6)).toBe('Стрічку видання 127.0.0.1 прибрано; пошук її не поверне.')
    expect(await ask('/feeds', 7)).not.toContain('127.0.0.1')
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
