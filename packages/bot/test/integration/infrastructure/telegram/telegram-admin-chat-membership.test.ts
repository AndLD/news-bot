import { TelegramAdminChatMembership } from '../../../../src/infrastructure/telegram/telegram-admin-chat-membership'
import { TelegramStub } from '../../../support/stubs/telegram-stub'

describe('TelegramAdminChatMembership', () => {
  const telegram = new TelegramStub()
  const membership = (): TelegramAdminChatMembership =>
    new TelegramAdminChatMembership({ token: '1:token', apiUrl: telegram.url, chatId: -5 })

  beforeAll(() => telegram.start())
  afterAll(() => telegram.stop())

  it.each([
    ['creator', true],
    ['administrator', true],
    ['member', true],
    ['restricted', false],
    ['left', false],
    ['kicked', false]
  ])('reports the status %s as member: %s', async (status, expected) => {
    telegram.setChatMember(-5, 7, status)
    expect(await membership().isMember(7)).toBe(expected)
  })

  it('counts a person the chat does not know as not a member', async () => {
    expect(await membership().isMember(8)).toBe(false)
  })

  it('rejects when Telegram fails otherwise', async () => {
    telegram.failNext('getChatMember', { error_code: 500, description: 'Internal' })
    await expect(membership().isMember(7)).rejects.toThrow()
  })
})
