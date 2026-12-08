import { FEED_SEARCH_PATTERN, JobSchedule } from '../../../src/interfaces/scheduling/job-schedule'

const HOUR = 60 * 60 * 1000

describe('JobSchedule', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('logs only a pass that has something to say (task 8.8)', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const passes = [undefined, { searched: 2 }]
    const logged: string[] = []
    const log = (_fields: object, message: string): void => void logged.push(message)
    const schedule = new JobSchedule({
      enabled: true,
      pattern: FEED_SEARCH_PATTERN,
      name: 'feed search',
      run: () => Promise.resolve(passes.shift()),
      log: { info: log, warn: log, error: log }
    })
    schedule.start()

    await jest.advanceTimersByTimeAsync(2 * HOUR)
    await schedule.stop()

    expect(logged).toEqual(['a feed search pass finished'])
  })
})
