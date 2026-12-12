import { ScheduledRunNotices } from '../../../../src/application/search/scheduled-run-notices'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import {
  failSearchRun,
  startSearchRun,
  succeedSearchRun,
  type FinishedSearchRun
} from '../../../../src/domain/search-run'
import { createTimeWindow } from '../../../../src/domain/time-window'
import { createLogger } from '../../../../src/infrastructure/logger/create-logger'
import { MongoSearchRunRepository } from '../../../../src/infrastructure/mongodb/mongo-search-run-repository'
import type { PublishedPost } from '../../../../src/domain/post'
import { AdminChatRunNotice } from '../../../../src/interfaces/admin-bot/admin-chat-run-notice'
import { PostResultOf } from '../../../support/builders/run-result'
import { LogLines } from '../../../support/log-lines'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'
import { useTestDatabase } from '../../support/test-database'

const TOKEN = '987654321:test-admin-token-00000000000000000'
const ADMIN_CHAT = -1001234567890
const FIRST = new Date('2026-12-01T05:00:00Z')
const HALF_A_DAY = 12 * 60 * 60 * 1000

/** The run number `index`, half a day after the one before it: 07:00 and 19:00 in Kyiv. */
function runAt(index: number, error?: string): FinishedSearchRun {
  const startedAt = new Date(FIRST.getTime() + index * HALF_A_DAY)
  const window = createTimeWindow(new Date(startedAt.getTime() - HALF_A_DAY), startedAt)
  const started = startSearchRun(`run-${String(index)}`, window, startedAt, RunTrigger.Scheduled)
  const counts = { found: 3, taken: error === undefined ? 3 : 0 }
  return error === undefined
    ? succeedSearchRun(started, counts, startedAt)
    : failSearchRun(started, error, counts, startedAt)
}

describe('the notices of the scheduled runs, over the stored runs and the Telegram stub', () => {
  const db = useTestDatabase()
  const stub = new TelegramStub()
  const out = new LogLines()

  beforeAll(async () => {
    await stub.start()
  })
  afterEach(() => {
    stub.clearRequests()
  })
  afterAll(() => stub.stop())

  /** The notices as a started process has them: a new one for each run, as after a restart, since the count is in the store. */
  const record = async (run: FinishedSearchRun, post = PostResultOf.noPost()): Promise<void> => {
    const runs = new MongoSearchRunRepository(db())
    await runs.save(run)
    const notices = new ScheduledRunNotices({
      runs,
      notice: new AdminChatRunNotice({ token: TOKEN, apiUrl: stub.url, chatId: ADMIN_CHAT }),
      clock: { now: () => new Date('2026-12-01T05:03:00Z') },
      log: createLogger('info', out)
    })
    await notices.finished(run, post)
  }

  const messages = (): string[] => stub.calls(TelegramMethod.SendMessage).map((call) => String(call.params['text']))

  it('tells the first, the third and every sixth failed run in a row, and the run that succeeds after them', async () => {
    for (let index = 0; index < 12; index++) {
      await record(runAt(index, 'the language model failed: Gemini answered 503'))
    }
    await record(runAt(12))
    await record(runAt(13))

    const calls = stub.calls(TelegramMethod.SendMessage)
    expect(calls.every((call) => call.token === TOKEN && call.params['chat_id'] === ADMIN_CHAT)).toBe(true)
    expect(messages()).toEqual([
      'Пошук за розкладом (01.12, 07:00) не вдався, допис не опубліковано: the language model failed: Gemini answered 503\nНевдалих запусків за розкладом поспіль: 1.',
      'Пошук за розкладом (02.12, 07:00) не вдався, допис не опубліковано: the language model failed: Gemini answered 503\nНевдалих запусків за розкладом поспіль: 3.',
      'Пошук за розкладом (03.12, 19:00) не вдався, допис не опубліковано: the language model failed: Gemini answered 503\nНевдалих запусків за розкладом поспіль: 6.',
      'Пошук за розкладом (06.12, 19:00) не вдався, допис не опубліковано: the language model failed: Gemini answered 503\nНевдалих запусків за розкладом поспіль: 12.',
      'Пошук за розкладом знову працює: запуск 07.12, 07:00 вдався. Невдалих запусків поспіль перед ним: 12.'
    ])
  })

  it('tells a rejected post, a post no channel took and a run that broke off, with a long reason cut', async () => {
    await record(runAt(0), PostResultOf.rejected(`${'я'.repeat(200)} cut off`))
    await record(runAt(1), PostResultOf.notDelivered())
    await new ScheduledRunNotices({
      runs: new MongoSearchRunRepository(db()),
      notice: new AdminChatRunNotice({ token: TOKEN, apiUrl: stub.url, chatId: ADMIN_CHAT }),
      clock: { now: () => new Date('2026-12-02T05:03:00Z') },
      log: createLogger('info', out)
    }).interrupted(new Error('the store failed to save the search run run-2'))

    expect(messages()).toEqual([
      `Пошук за розкладом (01.12, 07:00).\nДопис POST01 не опубліковано: його відхилила перевірка мови. ${'я'.repeat(200)}`,
      'Пошук за розкладом (01.12, 19:00).\nДопис POST01 не опубліковано: жоден канал його не прийняв. Подробиці — у журналі. Надіслати ще раз — /resend POST01.',
      'Пошук за розкладом не вдалося завершити (02.12, 07:03), допис міг не бути опублікований: the store failed to save the search run run-2\nПодробиці — у журналі.'
    ])
  })

  it('tells a post a channel got only part of: how many of how many messages and why, and whether the last may have gone out (I-33)', async () => {
    await record(runAt(0), PostResultOf.partlyDelivered())
    await record(runAt(1), PostResultOf.partlyDelivered(true))

    expect(messages()).toEqual([
      'Пошук за розкладом (01.12, 07:00).\nДопис POST01 дійшов не повністю:\n-100777: надіслано 1 з 2 повідомлень (Telegram could not be reached for sendMessage (ECONNRESET), tries made: 3)\nНадіслати решту — /resend POST01.',
      'Пошук за розкладом (01.12, 19:00).\nДопис POST01 дійшов не повністю:\n-100777: надіслано 1 з 2 повідомлень (Telegram could not be reached for sendMessage (ECONNRESET), tries made: 3). Останнє повідомлення могло дійти: перевірте канал перед /resend.\nНадіслати решту — /resend POST01.'
    ])
  })

  it('sends nothing for a post that every channel has whole', async () => {
    const whole = PostResultOf.published()

    await new AdminChatRunNotice({ token: TOKEN, apiUrl: stub.url, chatId: ADMIN_CHAT }).postPartlyDelivered(
      new Date('2026-12-01T05:00:00Z'),
      (whole as { post: PublishedPost }).post
    )

    expect(messages()).toEqual([])
  })

  it('logs a message Telegram refuses, without the token, and does not fail the run', async () => {
    stub.failNext(TelegramMethod.SendMessage, { error_code: 403, description: 'Forbidden: bot was kicked' })

    await expect(record(runAt(0, 'Gemini: 503'))).resolves.toBeUndefined()

    expect(out.lines.at(-1)).toMatchObject({
      runId: 'run-0',
      reason: expect.stringContaining('Forbidden: bot was kicked') as unknown,
      msg: 'the notice of a scheduled run could not be sent'
    })
    expect(out.text.join('')).not.toContain(TOKEN)
  })
})
