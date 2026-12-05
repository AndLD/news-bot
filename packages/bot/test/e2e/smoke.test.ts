import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

// The smoke spec of the harness (task 1.8): the built process starts from the example environment against the stubs and the MongoDB container,
// its admin bot polls the stub Telegram and reads a queued update, and SIGTERM stops it cleanly
describe('the process', () => {
  const world = useE2eWorld()

  it('starts, polls for the updates of the admin bot, and stops on SIGTERM', async () => {
    const adminToken = world.environment()['ADMIN_BOT_TOKEN'] ?? ''
    const bot = world.startBot()
    const isAdminPoll =
      (offset?: number) => (call: { token: string; method: string; params: Record<string, unknown> }) =>
        call.token === adminToken &&
        call.method === TelegramMethod.GetUpdates &&
        (offset === undefined || Number(call.params['offset']) === offset)

    await world.telegram.waitForCall(isAdminPoll())
    const updateId = world.telegram.queueUpdate(adminToken, {
      message: { message_id: 1, date: 0, chat: { id: -1001234567890, type: 'supergroup' }, text: 'hello' }
    })
    await world.telegram.waitForCall(isAdminPoll(updateId + 1))

    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.messages()).toEqual(['started', 'admin bot polling', 'stop signal received', 'stopped'])
    expect(bot.stderr).toBe('')
  })
})
