import { MessageDeleteFailed } from '../../../../src/application/errors/message-delete-failed'
import { Network } from '../../../../src/domain/network'
import { TelegramMessageDeleter } from '../../../../src/infrastructure/telegram/telegram-message-deleter'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const channel = { network: Network.Telegram, address: '@news_test_channel' }

describe('TelegramMessageDeleter', () => {
  const stub = new TelegramStub()
  const sleeps: number[] = []
  const deleter = new TelegramMessageDeleter({
    token: TOKEN,
    apiUrl: 'http://127.0.0.1:1',
    sleep: (ms) => {
      sleeps.push(ms)
      return Promise.resolve()
    }
  })
  let live: TelegramMessageDeleter

  beforeAll(async () => {
    await stub.start()
    live = new TelegramMessageDeleter({
      token: TOKEN,
      apiUrl: stub.url,
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })
  })
  afterEach(() => {
    stub.clearRequests()
    sleeps.length = 0
  })
  afterAll(() => stub.stop())

  it('deletes the message in the channel as the publisher bot', async () => {
    await live.deleteMessage(channel, '42')
    expect(stub.calls(TelegramMethod.DeleteMessage).map((call) => [call.token, call.params])).toEqual([
      [TOKEN, expect.objectContaining({ chat_id: '@news_test_channel', message_id: 42 }) as unknown]
    ])
  })

  it('deletes a message in a topic of a forum group by its chat alone', async () => {
    await live.deleteMessage({ network: Network.Telegram, address: '-1001234567890/42' }, '7')
    const params = stub.calls(TelegramMethod.DeleteMessage)[0]?.params
    expect(params).toMatchObject({ chat_id: '-1001234567890', message_id: 7 })
    expect(params).not.toHaveProperty('message_thread_id')
  })

  it('counts a message that is already gone as deleted', async () => {
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: 'Bad Request: message to delete not found'
    })
    await expect(live.deleteMessage(channel, '42')).resolves.toBeUndefined()
  })

  it('waits out a rate limit and tries again, then gives up after 3 tries', async () => {
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 429,
      description: 'Too Many Requests: retry after 2',
      parameters: { retry_after: 2 }
    })
    await live.deleteMessage(channel, '42')
    expect(sleeps).toEqual([2000])

    for (let attempt = 0; attempt < 3; attempt += 1) {
      stub.failNext(TelegramMethod.DeleteMessage, { error_code: 429, description: 'Too Many Requests' })
    }
    await expect(live.deleteMessage(channel, '42')).rejects.toThrow(MessageDeleteFailed)
    expect(sleeps).toEqual([2000, 1000, 1000])
  })

  it('fails when Telegram refuses, without the token in the message', async () => {
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: "Bad Request: message can't be deleted"
    })
    const failure = await live.deleteMessage(channel, '42').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(MessageDeleteFailed)
    expect((failure as Error).message).toContain("message can't be deleted")
    expect((failure as Error).message).not.toContain(TOKEN)
  })

  it('fails when Telegram cannot be reached', async () => {
    const failure = await deleter.deleteMessage(channel, '42').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(MessageDeleteFailed)
    expect((failure as Error).message).not.toContain(TOKEN)
  })
})
