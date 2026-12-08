import { secretCleaner } from '../../../../src/domain/secrets'
import { AdminChatRunNotice } from '../../../../src/interfaces/admin-bot/admin-chat-run-notice'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '987654321:test-admin-token-00000000000000000'
const OTHER_TOKEN = '123456789:AAmade-up-token-for-tests-00000000'
const ADMIN_CHAT = -1001234567890

describe('the errors sent to the admin chat', () => {
  const stub = new TelegramStub()

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  it('hold no token and no configured key, also where the notice cuts the reason short', async () => {
    const notice = new AdminChatRunNotice({
      token: TOKEN,
      apiUrl: stub.url,
      chatId: ADMIN_CHAT,
      clean: secretCleaner(['tvly-made-up-key'])
    })

    await notice.runFailed(new Date('2026-12-08T09:00:00Z'), `tvly-made-up-key ${'x'.repeat(170)} ${OTHER_TOKEN}`, 1)

    const [call] = stub.calls(TelegramMethod.SendMessage)
    expect(String(call?.params['text'])).toContain('[redacted] xxx')
    expect(String(call?.params['text'])).not.toMatch(/tvly-made-up-key|123456789:/)
  })
})
