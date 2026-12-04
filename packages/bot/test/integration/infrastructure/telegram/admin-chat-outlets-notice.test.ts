import { AdminChatOutletsNotice } from '../../../../src/interfaces/admin-bot/admin-chat-outlets-notice'
import { anOutlet } from '../../../support/fakes/memory-outlets'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '987654321:test-admin-token-00000000000000000'
const ADMIN_CHAT = -1001234567890

describe('AdminChatOutletsNotice', () => {
  const stub = new TelegramStub()

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  it('sends the notice of the outlets added to the admin chat as the admin bot', async () => {
    const notice = new AdminChatOutletsNotice({ token: TOKEN, apiUrl: stub.url, chatId: ADMIN_CHAT })

    await notice.outletsAdded([anOutlet('nv.ua'), anOutlet('unian.ua')])

    const [call] = stub.calls(TelegramMethod.SendMessage)
    expect(call?.token).toBe(TOKEN)
    expect(call?.params).toMatchObject({ chat_id: ADMIN_CHAT })
    expect(String(call?.params['text'])).toContain('(2): nv.ua, unian.ua.')
  })
})
