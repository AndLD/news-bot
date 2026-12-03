import {
  TELEGRAM_ADDRESS,
  parseTelegramAddress,
  sendParamsOf
} from '../../../../src/infrastructure/telegram/telegram-address'

describe('a Telegram address', () => {
  it.each(['@news_channel', '-1001234567890', '-1001234567890/42'])('accepts %s', (address) => {
    expect(TELEGRAM_ADDRESS.test(address)).toBe(true)
  })

  it.each(['news', '@abc', '-1001234567890/', '-1001234567890/0', '-1001234567890/x', '@news_channel/42', '-12345/42'])(
    'rejects %s',
    (address) => {
      expect(TELEGRAM_ADDRESS.test(address)).toBe(false)
    }
  )

  it('names the chat alone when it has no topic', () => {
    expect(parseTelegramAddress('@news_channel')).toEqual({ chatId: '@news_channel' })
    expect(parseTelegramAddress('-1001234567890')).toEqual({ chatId: '-1001234567890' })
  })

  it('names the chat and the topic of a forum group', () => {
    expect(parseTelegramAddress('-1001234567890/42')).toEqual({ chatId: '-1001234567890', topicId: 42 })
  })

  it('sends to a topic with message_thread_id, and to a chat with chat_id alone', () => {
    expect(sendParamsOf({ chatId: '-1001234567890', topicId: 42 })).toEqual({
      chat_id: '-1001234567890',
      message_thread_id: 42
    })
    expect(sendParamsOf({ chatId: '@news_channel' })).toEqual({ chat_id: '@news_channel' })
  })
})
