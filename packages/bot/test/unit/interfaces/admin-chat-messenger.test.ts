import { Api, GrammyError, HttpError } from 'grammy'

import { AdminChatMessenger } from '../../../src/interfaces/admin-bot/admin-chat-messenger'

const networkError = new HttpError("Network request for 'sendMessage' failed!", new Error('socket hang up'))

function refusal(code: number, retryAfter?: number): GrammyError {
  return new GrammyError(
    "Call to 'sendMessage' failed!",
    {
      ok: false,
      error_code: code,
      description: 'refused',
      ...(retryAfter !== undefined && { parameters: { retry_after: retryAfter } })
    },
    'sendMessage',
    {}
  )
}

describe('AdminChatMessenger', () => {
  let waits: number[]
  let send: jest.SpyInstance

  const messenger = (): AdminChatMessenger =>
    new AdminChatMessenger({
      token: '1:token',
      apiUrl: 'http://localhost:1',
      chatId: -100,
      sleep: (ms) => {
        waits.push(ms)
        return Promise.resolve()
      }
    })

  const failWith = (...errors: Error[]): void => {
    for (const error of errors) {
      send.mockRejectedValueOnce(error)
    }
  }

  beforeEach(() => {
    waits = []
    send = jest.spyOn(Api.prototype, 'sendMessage').mockResolvedValue({} as never)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each([
    ['a network error', networkError],
    ['an error of the server', refusal(502)],
    ['a limit of requests', refusal(429)]
  ])('tries again after %s', async (_what, error) => {
    failWith(error)

    await messenger().send('text')

    expect(send).toHaveBeenCalledTimes(2)
    expect(waits).toEqual([2000])
  })

  it.each([
    ['a bad request', refusal(400)],
    ['a bot removed from the chat', refusal(403)],
    ['an error that is not of Telegram', new TypeError('broken')]
  ])('does not try again after %s', async (_what, error) => {
    failWith(error)

    await expect(messenger().send('text')).rejects.toBe(error)
    expect(send).toHaveBeenCalledTimes(1)
    expect(waits).toEqual([])
  })

  it('waits the time a limit of requests names', async () => {
    failWith(refusal(429, 15))

    await messenger().send('text')

    expect(waits).toEqual([15_000])
  })

  it('gives up at once when the limit names more than it may wait', async () => {
    const limit = refusal(429, 60)
    failWith(limit)

    await expect(messenger().send('text')).rejects.toBe(limit)
    expect(waits).toEqual([])
  })

  it('gives up after four tries, with the last error', async () => {
    const last = refusal(500)
    failWith(networkError, networkError, networkError, last)

    await expect(messenger().send('text')).rejects.toBe(last)
    expect(waits).toEqual([2000, 4000, 8000])
  })

  it('never waits more than twenty seconds in all', async () => {
    const limit = refusal(429, 12)
    failWith(limit, limit, limit)

    await expect(messenger().send('text')).rejects.toBe(limit)
    expect(waits).toEqual([12_000])
  })

  it('waits really between the tries when told no other wait', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] })
    const waiting = new AdminChatMessenger({ token: '1:token', apiUrl: 'http://localhost:1', chatId: -100 })
    failWith(refusal(502))
    const sent = waiting.send('text')
    await jest.advanceTimersByTimeAsync(2000)

    await expect(sent).resolves.toBeUndefined()
    jest.useRealTimers()
  })
})
