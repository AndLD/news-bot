import { createLogger } from '../../../../src/infrastructure/logger/create-logger'
import { AdminChatRunNotice } from '../../../../src/interfaces/admin-bot/admin-chat-run-notice'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '987654321:test-admin-token-00000000000000000'
const ADMIN_CHAT = -1001234567890
const STARTED = new Date('2026-12-08T17:00:00Z')

describe('a message to the admin chat over a network that fails (I-26)', () => {
  const stub = new TelegramStub()
  let waits: number[]

  const notice = (): AdminChatRunNotice =>
    new AdminChatRunNotice({
      token: TOKEN,
      apiUrl: stub.url,
      chatId: ADMIN_CHAT,
      sleep: (ms) => {
        waits.push(ms)
        return Promise.resolve()
      }
    })

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    waits = []
  })

  it('is tried again after a broken connection, and reaches the chat once', async () => {
    stub.breakNext(TelegramMethod.SendMessage)

    await notice().runsRecovered(STARTED, 3)

    const calls = stub.calls(TelegramMethod.SendMessage)
    // The broken request and the one that was answered
    expect(calls).toHaveLength(2)
    expect(calls[1]?.params).toEqual(calls[0]?.params)
    expect(waits).toEqual([2000])
  })

  it('is logged after the last try with the code of the network error and no token', async () => {
    for (let tries = 0; tries < 4; tries++) {
      stub.breakNext(TelegramMethod.SendMessage)
    }
    const lines: string[] = []
    const logger = createLogger('info', { write: (line: string) => void lines.push(line) })

    const failed = await notice()
      .runsRecovered(STARTED, 3)
      .catch((error: unknown) => error)
    logger.warn({ err: failed }, 'the notice could not be sent')

    expect(stub.calls(TelegramMethod.SendMessage)).toHaveLength(4)
    expect(waits).toEqual([2000, 4000, 8000])
    expect(lines.join('')).toContain('"code":"ECONNRESET"')
    expect(lines.join('')).not.toContain(TOKEN)
  })
})
