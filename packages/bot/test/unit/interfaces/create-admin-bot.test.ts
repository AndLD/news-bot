import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { createAdminBot, type AdminBotOptions } from '../../../src/interfaces/admin-bot/create-admin-bot'

const ADMIN = 7
const sent: { method: string; payload: Record<string, unknown> }[] = []
const errors: object[] = []

async function botWith(statistics: Partial<AdminBotOptions['statistics']>): Promise<ReturnType<typeof createAdminBot>> {
  const bot = createAdminBot({
    token: '1:token',
    apiUrl: 'http://localhost:1',
    access: { isAdministrator: (id) => Promise.resolve(id === ADMIN) },
    statistics: {
      counts: () => Promise.reject(new Error('the store is down')),
      lastRuns: () => Promise.resolve([]),
      channelPosts: () => Promise.resolve([]),
      recentPosts: () => Promise.resolve([]),
      ...statistics
    },
    log: { error: (fields) => errors.push(fields) }
  })
  bot.api.config.use((_previous, method, payload) => {
    sent.push({ method, payload: payload })
    return Promise.resolve({
      ok: true,
      result: method === 'getMe' ? { id: 1, is_bot: true, first_name: 'Bot', username: 'bot' } : true
    } as never)
  })
  await bot.init()
  return bot
}

const command = (userId: number, text: string): Parameters<ReturnType<typeof createAdminBot>['handleUpdate']>[0] => ({
  update_id: 1,
  message: {
    message_id: 1,
    date: 1,
    from: { id: userId, is_bot: false, first_name: 'Person' },
    chat: { id: userId, type: 'private', first_name: 'Person' },
    text,
    entities: [{ type: 'bot_command', offset: 0, length: text.length }]
  }
})

describe('the admin bot commands', () => {
  beforeEach(() => {
    sent.length = 0
    errors.length = 0
  })

  it('answers each statistics command of an administrator from the statistics', async () => {
    const bot = await botWith({})
    for (const text of ['/runs', '/channels', '/posts']) {
      await bot.handleUpdate(command(ADMIN, text))
    }
    expect(sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])).toEqual([
      AdminBotText.NoRuns,
      AdminBotText.NoChannels,
      AdminBotText.NoPosts
    ])
  })

  it('apologises and logs when the store fails', async () => {
    const bot = await botWith({})
    await bot.handleUpdate(command(ADMIN, '/stats'))
    expect(sent.find((call) => call.method === 'sendMessage')?.payload['text']).toBe(AdminBotText.Failed)
    expect(errors).toEqual([expect.objectContaining({ command: 'stats' })])
  })

  it('answers a stranger nothing', async () => {
    const bot = await botWith({})
    await bot.handleUpdate(command(99, '/stats'))
    expect(sent.filter((call) => call.method === 'sendMessage')).toEqual([])
  })
})
