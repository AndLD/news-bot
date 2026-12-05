import { RetryableFailure, retryWithBackoff } from '../../../../src/infrastructure/http/retry-with-backoff'

class Exhausted extends Error {}

describe('retryWithBackoff', () => {
  const sleeps: number[] = []
  const options = {
    maxTries: 4,
    firstBackoffMs: 100,
    sleep: (ms: number): Promise<void> => {
      sleeps.push(ms)
      return Promise.resolve()
    },
    exhausted: (failure: RetryableFailure): Error => new Exhausted(failure.message)
  }

  beforeEach(() => {
    sleeps.length = 0
  })

  /** An attempt that fails retryably `failures` times, then answers. */
  const failingFirst = (failures: number): jest.Mock<Promise<string>> => {
    let calls = 0
    return jest.fn(() =>
      ++calls <= failures ? Promise.reject(new RetryableFailure('overloaded')) : Promise.resolve('ok')
    )
  }

  it('answers after retryable failures, doubling the wait each time', async () => {
    const attempt = failingFirst(2)

    await expect(retryWithBackoff(attempt, options)).resolves.toBe('ok')
    expect(attempt).toHaveBeenCalledTimes(3)
    expect(sleeps).toEqual([100, 200])
  })

  it('throws the exhausted error when the last try fails too', async () => {
    const attempt = failingFirst(4)

    await expect(retryWithBackoff(attempt, options)).rejects.toThrow(Exhausted)
    expect(attempt).toHaveBeenCalledTimes(4)
    expect(sleeps).toEqual([100, 200, 400])
  })

  it('passes any other error through at once', async () => {
    const attempt = jest.fn(() => Promise.reject(new TypeError('bad request')))

    await expect(retryWithBackoff(attempt, options)).rejects.toThrow(TypeError)
    expect(attempt).toHaveBeenCalledTimes(1)
    expect(sleeps).toEqual([])
  })
})
