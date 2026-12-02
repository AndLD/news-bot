import { DeleteOutcome, type DeleteResult } from '../../../src/application/post/delete-post'
import { Network } from '../../../src/domain/network'
import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { createAdminBot, type AdminBotOptions } from '../../../src/interfaces/admin-bot/create-admin-bot'

const ADMIN = 7
const sent: { method: string; payload: Record<string, unknown> }[] = []
const errors: object[] = []
const deleted: string[] = []
let deletion: () => Promise<DeleteResult> = () => Promise.resolve({ outcome: DeleteOutcome.Deleted })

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
    deletePost: {
      delete: (postId) => {
        deleted.push(postId)
        return deletion()
      }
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
    entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
  }
})

describe('the admin bot commands', () => {
  beforeEach(() => {
    sent.length = 0
    errors.length = 0
    deleted.length = 0
    deletion = () => Promise.resolve({ outcome: DeleteOutcome.Deleted })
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

  describe('/delete', () => {
    const reply = (): unknown => sent.find((call) => call.method === 'sendMessage')?.payload['text']

    it('takes down the post of the id it is given, in upper case, and says so', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete abc234'))
      expect(deleted).toEqual(['ABC234'])
      expect(reply()).toBe(AdminBotText.PostDeleted('ABC234'))
    })

    it.each([[''], ['A B']])('explains the use of the command when the id is %j', async (argument) => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, `/delete ${argument}`.trim()))
      expect(deleted).toEqual([])
      expect(reply()).toBe(AdminBotText.DeleteUsage)
    })

    it.each([
      [{ outcome: DeleteOutcome.AlreadyDeleted }, AdminBotText.PostAlreadyDeleted('ABC234')],
      [{ outcome: DeleteOutcome.NotFound }, AdminBotText.PostNotFound('ABC234')],
      [{ outcome: DeleteOutcome.NotPublished }, AdminBotText.PostNotPublished('ABC234')],
      [
        {
          outcome: DeleteOutcome.Failed,
          failures: [{ channel: { network: Network.Telegram, address: '@a' }, messageId: '1', reason: 'x' }]
        },
        AdminBotText.PostDeleteFailed('ABC234', 1)
      ]
    ] as [DeleteResult, string][])('answers %j', async (result, text) => {
      deletion = () => Promise.resolve(result)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete ABC234'))
      expect(reply()).toBe(text)
    })

    it('apologises and logs when the store fails', async () => {
      deletion = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete ABC234'))
      expect(reply()).toBe(AdminBotText.Failed)
      expect(errors).toEqual([expect.objectContaining({ command: 'delete' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/delete ABC234'))
      expect(deleted).toEqual([])
    })
  })
})
