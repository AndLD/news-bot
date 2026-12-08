import { HttpError } from 'grammy'

import { AdminAccess } from '../../../../src/application/admin/admin-access'
import { createLogger } from '../../../../src/infrastructure/logger/create-logger'
import { LogLevel } from '../../../../src/infrastructure/logger/log-level'
import { TelegramAdminChatMembership } from '../../../../src/infrastructure/telegram/telegram-admin-chat-membership'
import { LogLines } from '../../../support/log-lines'

const TOKEN = '123456789:AAmade-up-token-for-tests-00000000'
/** Nothing listens on port 1 of the machine. */
const CLOSED_PORT = 'http://127.0.0.1:1'

describe('a network error of Telegram in the log', () => {
  const membership = new TelegramAdminChatMembership({ token: TOKEN, apiUrl: CLOSED_PORT, chatId: -1001 })

  it('holds the token in the error of the library', async () => {
    const error: unknown = await membership.isMember(1).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(HttpError)
    expect(String((error as HttpError).error)).toContain(TOKEN)
  })

  it('writes the error, its cause and no part of the token', async () => {
    const out = new LogLines()
    const access = new AdminAccess({
      membership,
      clock: { now: () => new Date('2026-12-08T09:00:00Z') },
      log: createLogger(LogLevel.Info, out)
    })

    expect(await access.isAdministrator(1)).toBe(false)

    expect(out.lines[0]).toMatchObject({ err: { type: 'HttpError', cause: { type: 'FetchError' } } })
    expect(out.text.join('')).toContain('/bot[redacted]/getChatMember')
    expect(out.text.join('')).not.toContain('AAmade-up-token')
  })
})
