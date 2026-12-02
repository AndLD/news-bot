import { startApplication, type Application } from '../../../../src/main'
import { LogLines } from '../../../support/log-lines'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'
import { validEnvironment } from '../../../support/valid-environment'
import { connectionString, workerDatabaseName } from '../../support/test-database'

const ADMIN_TOKEN = validEnvironment['ADMIN_BOT_TOKEN'] ?? ''
const ADMIN_CHAT = Number(validEnvironment['ADMIN_CHAT_ID'])
const MEMBER = 101
const FORMER_MEMBER = 102
const STRANGER = 103

describe('the admin bot against the stub Telegram', () => {
  const telegram = new TelegramStub()
  let application: Application

  beforeAll(async () => {
    await telegram.start()
    const uri = new URL(connectionString())
    uri.pathname = `/${workerDatabaseName()}`
    uri.searchParams.set('directConnection', 'true')
    telegram.setChatMember(ADMIN_CHAT, MEMBER, 'member')
    telegram.setChatMember(ADMIN_CHAT, FORMER_MEMBER, 'left')
    application = await startApplication(
      { ...validEnvironment, TELEGRAM_API_URL: telegram.url, MONGODB_URI: uri.toString() },
      new LogLines()
    )
  })
  afterAll(async () => {
    await application.stop()
    await telegram.stop()
  })

  const say = (userId: number, text: string): number =>
    telegram.queueUpdate(ADMIN_TOKEN, {
      message: {
        message_id: userId,
        date: 1,
        from: { id: userId, is_bot: false, first_name: 'Person' },
        chat: { id: userId, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.length }]
      }
    })
  const answersTo = (userId: number): ReturnType<TelegramStub['calls']> =>
    telegram.calls(TelegramMethod.SendMessage).filter((call) => call.params['chat_id'] === userId)

  it('answers /start and /help of a member in Ukrainian', async () => {
    say(MEMBER, '/start')
    say(MEMBER, '/help')
    await telegram.waitForCall(
      (call) =>
        call.method === TelegramMethod.SendMessage &&
        call.params['text'] !== undefined &&
        answersTo(MEMBER).length === 2
    )
    const [start, help] = answersTo(MEMBER)
    expect(start?.token).toBe(ADMIN_TOKEN)
    expect(String(start?.params['text'])).toContain('адмін-бот')
    expect(String(help?.params['text'])).toContain('/help')
  })

  it('does not answer a former member or a stranger', async () => {
    say(FORMER_MEMBER, '/start')
    say(STRANGER, '/help')
    // A later answer to a member shows the two updates before it were read and dropped
    const last = say(MEMBER, '/start')
    await telegram.waitForCall(
      (call) => call.method === TelegramMethod.GetUpdates && Number(call.params['offset']) === last + 1
    )
    await telegram.waitForCall(
      (call) => call.method === TelegramMethod.SendMessage && call.params['chat_id'] === MEMBER
    )
    expect(answersTo(FORMER_MEMBER)).toEqual([])
    expect(answersTo(STRANGER)).toEqual([])
  })

  it('does not answer an update that has no sender', async () => {
    const id = telegram.queueUpdate(ADMIN_TOKEN, {
      channel_post: { message_id: 1, date: 1, chat: { id: 5, type: 'channel' }, text: '/start' }
    })
    await telegram.waitForCall(
      (call) => call.method === TelegramMethod.GetUpdates && Number(call.params['offset']) === id + 1
    )
    expect(answersTo(5)).toEqual([])
  })
})
