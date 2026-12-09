import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The spec of the take-down in the admin bot (task 5.6, the exit criteria of phase 5): an administrator names a published post by its post id and the
// built process deletes every message of it from every channel of the stub Telegram and marks it deleted; an unknown id and a post already deleted
// are answered; a person outside the admin chat gets no answer and nothing is deleted.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
const STRANGER = 999
const PUBLISHER_TOKEN = '123456789:'
const FIRST = { network: 'telegram', address: '@first_channel' }
const SECOND = { network: 'telegram', address: '@second_channel' }

describe('the take-down of a post in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  const seed = async (): Promise<void> => {
    const post = (id: string, extra: Record<string, unknown>): Record<string, unknown> => ({
      id,
      runId: `run-${id}`,
      listedItemIds: ['a'],
      skippedItemIds: [],
      composedAt: new Date('2026-11-01T05:00:00Z'),
      ...extra
    })
    await world
      .db()
      .collection('posts')
      .insertMany([
        post('PUB222', {
          state: 'published',
          publishedAt: new Date('2026-11-01T05:01:00Z'),
          messages: [
            { channel: FIRST, messageIds: ['11', '12'] },
            { channel: SECOND, messageIds: ['21'] }
          ],
          missed: [
            { channel: { network: 'telegram', address: '@third_channel' }, reason: 'text refused', messageIds: ['31'] }
          ]
        }),
        post('GONE22', {
          state: 'deleted',
          publishedAt: new Date('2026-10-31T05:01:00Z'),
          deletedAt: new Date('2026-11-01T05:00:00Z'),
          messages: [{ channel: FIRST, messageIds: ['5'] }]
        })
      ])
  }

  const ask = async (userId: number, text: string): Promise<string[]> => {
    world.telegram.clearRequests()
    const updateId = world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: userId,
        date: 1,
        from: { id: userId, is_bot: false, first_name: 'Person' },
        chat: { id: userId, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
      }
    })
    await world.telegram.waitForCall(
      (call) =>
        call.token === adminToken() &&
        call.method === TelegramMethod.GetUpdates &&
        Number(call.params['offset']) === updateId + 1
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
    return world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === userId)
      .map((call) => String(call.params['text']))
  }

  const deleted = (): string[] =>
    world.telegram
      .calls(TelegramMethod.DeleteMessage)
      .filter((call) => call.token.startsWith(PUBLISHER_TOKEN))
      .map((call) => `${String(call.params['chat_id'])}/${String(call.params['message_id'])}`)

  it('deletes a published post from every channel by its post id and marks it deleted', async () => {
    await seed()
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot()
    await bot.waitForLog('admin bot polling')

    expect(await ask(ADMINISTRATOR, '/delete pub222')).toEqual(['Допис PUB222 видалено з усіх каналів.'])

    expect(deleted()).toEqual(['@first_channel/11', '@first_channel/12', '@second_channel/21', '@third_channel/31'])
    expect(await world.db().collection('posts').findOne({ id: 'PUB222' })).toMatchObject({ state: 'deleted' })
    expect(await ask(ADMINISTRATOR, '/delete PUB222')).toEqual(['Допис PUB222 уже видалено.'])
    expect(deleted()).toEqual([])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('answers an unknown post id, a post already deleted, and a command with no id', async () => {
    await seed()
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot()
    await bot.waitForLog('admin bot polling')

    expect(await ask(ADMINISTRATOR, '/delete NONE22')).toEqual(['Допису з кодом NONE22 немає.'])
    expect(await ask(ADMINISTRATOR, '/delete GONE22')).toEqual(['Допис GONE22 уже видалено.'])
    expect(await ask(ADMINISTRATOR, '/delete')).toEqual(['Вкажіть код допису: /delete <код>. Коди — у /posts.'])
    expect(deleted()).toEqual([])
    await bot.stop('SIGTERM')
  })

  it('keeps the post published and says so when a message could not be deleted, and deletes it on the next try', async () => {
    await seed()
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    world.telegram.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: "Bad Request: message can't be deleted"
    })
    const bot = world.startBot()
    await bot.waitForLog('admin bot polling')

    expect(await ask(ADMINISTRATOR, '/delete PUB222')).toEqual([
      'Не вдалося видалити допис PUB222 з усіх каналів: не видалено повідомлень — 1. Спробуйте ще раз.'
    ])
    expect(await world.db().collection('posts').findOne({ id: 'PUB222' })).toMatchObject({ state: 'published' })
    expect(await ask(ADMINISTRATOR, '/delete PUB222')).toEqual(['Допис PUB222 видалено з усіх каналів.'])
    expect(await world.db().collection('posts').findOne({ id: 'PUB222' })).toMatchObject({ state: 'deleted' })
    await bot.stop('SIGTERM')
  })

  it('does not delete anything for a person outside the admin chat', async () => {
    await seed()
    const bot = world.startBot()
    await bot.waitForLog('admin bot polling')

    expect(await ask(STRANGER, '/delete PUB222')).toEqual([])
    expect(deleted()).toEqual([])
    expect(await world.db().collection('posts').findOne({ id: 'PUB222' })).toMatchObject({ state: 'published' })
    await bot.stop('SIGTERM')
  })
})
