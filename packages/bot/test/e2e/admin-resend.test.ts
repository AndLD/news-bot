import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the resend in the admin bot (task 6.12): a /run whose post the stub Telegram refuses leaves the post composed and names
// /resend; /posts shows it as not delivered; /resend <post id> writes, checks and publishes it again, stores it as published with its
// messages, and a second /resend of it is refused.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
// No time of the schedule comes during the spec; the news of the fixture is of 1 December, held by a window of 48 hours
const START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

describe('the resend of a post in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''
  const publisherToken = (): string => world.environment()['PUBLISHER_BOT_TOKEN'] ?? ''

  const queueWriting = (): void => {
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
  }

  const queueRun = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    queueWriting()
  }

  const answers = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === ADMINISTRATOR)
      .map((call) => String(call.params['text']))

  const channelMessages = (): number =>
    world.telegram.calls().filter((call) => call.token === publisherToken() && call.method.startsWith('send')).length

  /** Sends a command and waits until the admin bot has given this many answers in all. */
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
    return answers().slice(total - 1)
  }

  it('publishes again a post that reached no channel, and stores it with its messages', async () => {
    queueRun()
    world.telegram.failNext(
      TelegramMethod.SendMessage,
      { error_code: 400, description: 'Bad Request: ENTITIES_TOO_LONG' },
      publisherToken()
    )
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({ clockStart: START, changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48' } })
    await bot.waitForLog('admin bot polling')

    const [notDelivered] = await ask('/run', 2)
    const composed = await world.db().collection('posts').findOne({})
    const postId = String(composed?.['id'])
    expect(composed).toMatchObject({ state: 'composed' })
    expect(notDelivered).toContain(`Допис ${postId} не опубліковано: жоден канал його не прийняв.`)
    expect(notDelivered).toContain(`Надіслати ще раз — /resend ${postId}.`)
    expect(channelMessages()).toBe(1)

    const [posts] = await ask('/posts', 3)
    expect(posts).toContain(`${postId} — `)
    expect(posts).toContain('— не доставлено')

    queueWriting()
    expect(await ask(`/resend ${postId.toLowerCase()}`, 4)).toEqual([
      `Допис ${postId} надіслано ще раз і опубліковано, новин у ньому: 2.`
    ])
    const published = await world.db().collection('posts').findOne({ id: postId })
    expect(published).toMatchObject({ state: 'published', listedItemIds: composed?.['listedItemIds'] as unknown })
    const messages = published?.['messages'] as { channel: unknown; messageIds: string[] }[]
    expect(messages.map((entry) => entry.channel)).toEqual([{ network: 'telegram', address: '@example_news_channel' }])
    expect(messages[0]?.messageIds.length).toBeGreaterThan(0)
    expect(channelMessages()).toBe(1 + Number(messages[0]?.messageIds.length))

    expect(await ask(`/resend ${postId}`, 5)).toEqual([
      `Допис ${postId} не надіслано: його стан — «опубліковано». Надіслати ще раз можна лише допис, що не дійшов до жодного каналу, або решту допису, що дійшов не повністю.`
    ])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })
})
