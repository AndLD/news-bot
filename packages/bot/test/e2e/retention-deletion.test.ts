import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The spec of the retention deletion (task 5.2, the exit criteria of phase 5): the built process, started a few seconds before the hour, finds the
// published posts older than the retention period and deletes every message of each in every channel of the stub Telegram, storing the post as
// deleted; a recent post is left alone, and with the switch off nothing is deleted.
const BEFORE_THE_HOUR = new Date('2026-12-05T08:59:56Z')
const PUBLISHER_TOKEN = '123456789:'
const FIRST = { network: 'telegram', address: '@first_channel' }
const SECOND = { network: 'telegram', address: '@second_channel' }

const post = (id: string, publishedAt: string, messages: unknown[]): Record<string, unknown> => ({
  id,
  runId: `run-${id}`,
  listedItemIds: ['a'],
  skippedItemIds: [],
  composedAt: new Date(publishedAt),
  state: 'published',
  publishedAt: new Date(publishedAt),
  messages
})

describe('the retention deletion', () => {
  const world = useE2eWorld()

  const seed = async (): Promise<void> => {
    await world
      .db()
      .collection('posts')
      .insertMany([
        post('OLD222', '2026-12-01T05:01:00Z', [
          { channel: FIRST, messageIds: ['11', '12'] },
          { channel: SECOND, messageIds: ['21'] }
        ]),
        post('NEW222', '2026-12-04T05:01:00Z', [{ channel: FIRST, messageIds: ['31'] }])
      ])
  }

  const deleted = (): string[] =>
    world.telegram
      .calls(TelegramMethod.DeleteMessage)
      .filter((call) => call.token.startsWith(PUBLISHER_TOKEN))
      .map((call) => `${String(call.params['chat_id'])}/${String(call.params['message_id'])}`)

  it('deletes every message of a post older than the retention period from every channel, and marks it deleted', async () => {
    await seed()

    const bot = world.startBot({ clockStart: BEFORE_THE_HOUR, changes: { RETENTION_ENABLED: 'true' } })
    await bot.waitForLog('a retention pass finished', 30000)

    expect(deleted()).toEqual(['@first_channel/11', '@first_channel/12', '@second_channel/21'])
    expect(await world.db().collection('posts').findOne({ id: 'OLD222' })).toMatchObject({
      state: 'deleted',
      messages: [
        { channel: FIRST, messageIds: ['11', '12'] },
        { channel: SECOND, messageIds: ['21'] }
      ]
    })
    const deletedAt = (await world.db().collection('posts').findOne({ id: 'OLD222' }))?.['deletedAt'] as Date
    // The seeded clock keeps running from the tick at 09:00
    expect(deletedAt.getTime() - new Date('2026-12-05T09:00:00Z').getTime()).toBeLessThan(5000)
    expect(deletedAt.getTime()).toBeGreaterThanOrEqual(new Date('2026-12-05T09:00:00Z').getTime())
    expect(await world.db().collection('posts').findOne({ id: 'NEW222' })).toMatchObject({ state: 'published' })
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('deletes nothing when the switch is left off, as it is by default', async () => {
    await seed()

    const bot = world.startBot({ clockStart: BEFORE_THE_HOUR })
    await new Promise((resolve) => setTimeout(resolve, 7000))

    expect(deleted()).toEqual([])
    expect(bot.messages()).not.toContain('a retention pass finished')
    expect(await world.db().collection('posts').countDocuments({ state: 'published' })).toBe(2)
    await bot.stop('SIGTERM')
  })
})
