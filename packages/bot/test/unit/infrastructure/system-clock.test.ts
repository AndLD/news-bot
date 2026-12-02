import { SystemClock } from '../../../src/infrastructure/system-clock'

describe('SystemClock', () => {
  it('returns the time of the machine', () => {
    const before = Date.now()
    const now = new SystemClock().now().getTime()
    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(Date.now())
  })

  it('returns a new date on each call', () => {
    const clock = new SystemClock()
    expect(clock.now()).not.toBe(clock.now())
  })
})
