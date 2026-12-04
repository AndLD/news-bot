import { AdminBotText } from '../../../../src/interfaces/admin-bot/admin-bot-texts'
import { startApplication, type Application } from '../../../../src/main'
import { LogLines } from '../../../support/log-lines'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'
import { validEnvironment } from '../../../support/valid-environment'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

const ADMIN_TOKEN = validEnvironment['ADMIN_BOT_TOKEN'] ?? ''
const ADMIN_CHAT = Number(validEnvironment['ADMIN_CHAT_ID'])
const MEMBER = 101
const FORMER_MEMBER = 102
const STRANGER = 103

describe('the admin bot against the stub Telegram', () => {
  const telegram = new TelegramStub()
  let application: Application
  // Empties the database of the worker after each test, so the run and the switch of these tests do not reach the next file
  const db = useTestDatabase()

  beforeAll(async () => {
    await telegram.start()
    const uri = new URL(connectionString())
    uri.pathname = `/${workerDatabaseName()}`
    uri.searchParams.set('directConnection', 'true')
    telegram.setChatMember(ADMIN_CHAT, MEMBER, 'member')
    telegram.setChatMember(ADMIN_CHAT, FORMER_MEMBER, 'left')
    application = await startApplication(
      // The search services point at the stub too, which knows none of their paths, so a run fails at once and never leaves the machine
      {
        ...validEnvironment,
        TELEGRAM_API_URL: telegram.url,
        TAVILY_API_URL: telegram.url,
        GEMINI_API_URL: telegram.url,
        MONGODB_URI: uri.toString()
      },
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
        entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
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

  const answersAfter = async (userId: number, count: number): Promise<string[]> => {
    await telegram.waitForCall(() => answersTo(userId).length >= count)
    return answersTo(userId).map((call) => String(call.params['text']))
  }

  it('pauses and resumes the schedule in the store, and says when it already is in that state', async () => {
    const admin = 201
    telegram.setChatMember(ADMIN_CHAT, admin, 'member')
    for (const text of ['/pause', '/pause', '/resume', '/resume']) {
      say(admin, text)
    }
    expect(await answersAfter(admin, 4)).toEqual([
      AdminBotText.Paused,
      AdminBotText.AlreadyPaused,
      AdminBotText.Resumed,
      AdminBotText.AlreadyRunning
    ])
  })

  it('starts a manual run with /run, answers when it ends, and shows it as manual in /runs', async () => {
    const admin = 202
    telegram.setChatMember(ADMIN_CHAT, admin, 'member')
    say(admin, '/run')
    const [started, ended] = await answersAfter(admin, 2)
    expect(started).toBe(AdminBotText.RunStarted)
    expect(ended).toContain('Пошук не вдався, допис не опубліковано')

    say(admin, '/runs')
    const runs = (await answersAfter(admin, 3))[2]
    expect(runs).toContain('— помилка (вручну)')
  })
  it('sets the times of the schedule in the store with /schedule, shows them, and brings SEARCH_SCHEDULE (its default) back with reset', async () => {
    const admin = 203
    telegram.setChatMember(ADMIN_CHAT, admin, 'member')
    say(admin, '/schedule 21:15,06:45')
    expect(await answersAfter(admin, 1)).toEqual([AdminBotText.ScheduleSet('06:45, 21:15')])
    expect(
      await db()
        .collection('settings')
        .findOne({ id: 'schedule-times' }, { projection: { _id: 0 } })
    ).toEqual({
      id: 'schedule-times',
      times: ['06:45', '21:15']
    })

    say(admin, '/schedule')
    const shown = (await answersAfter(admin, 2))[1]
    expect(shown).toContain('06:45, 21:15')
    expect(shown).toContain(AdminBotText.ScheduleFromAdminBot)

    say(admin, '/schedule reset')
    expect((await answersAfter(admin, 3))[2]).toBe(AdminBotText.ScheduleReset('07:00, 16:00'))
    expect(await db().collection('settings').countDocuments({ id: 'schedule-times' })).toBe(0)
  })
})
