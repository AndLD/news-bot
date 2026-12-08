import { createLogger } from '../../../src/infrastructure/logger/create-logger'
import type { ScheduledRun } from '../../../src/interfaces/scheduling/search-schedule'
import { SearchSchedule } from '../../../src/interfaces/scheduling/search-schedule'
import { LogLines } from '../../support/log-lines'

const HOUR = 60 * 60 * 1000
const finished: ScheduledRun = { id: 'r1', outcome: 'succeeded', counts: { found: 3, taken: 1 } }

// The lines of the schedule as the logger of the process writes them (I-22)
describe('the log lines of the search schedule', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('keep the time of the line: every line of the schedule has a number in "time"', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const out = new LogLines()
    // A tick that runs, one skipped over a run still working, a run that cannot be recorded, a paused tick and an unreadable switch
    const starts: (Promise<ScheduledRun> | undefined)[] = []
    const switches: (() => Promise<boolean>)[] = []
    const schedule = new SearchSchedule({
      times: ['07:00'],
      job: { start: () => starts.shift() },
      pause: { isPaused: () => (switches.shift() ?? (() => Promise.resolve(false)))() },
      log: createLogger('info', out)
    })
    schedule.start()

    starts.push(Promise.resolve(finished))
    await jest.advanceTimersByTimeAsync(5 * HOUR)
    starts.push(undefined)
    await jest.advanceTimersByTimeAsync(24 * HOUR)
    const unrecorded = Promise.reject(new Error('the store is down'))
    unrecorded.catch(() => undefined)
    starts.push(unrecorded)
    await jest.advanceTimersByTimeAsync(24 * HOUR)
    switches.push(() => Promise.resolve(true))
    await jest.advanceTimersByTimeAsync(24 * HOUR)
    switches.push(() => Promise.reject(new Error('the store is down')))
    await jest.advanceTimersByTimeAsync(24 * HOUR)
    schedule.reschedule(['08:00'])
    await schedule.stop()

    expect(out.messages()).toEqual([
      'a search run starts',
      'a search run finished',
      'a search run is still working, so this tick is skipped',
      'a search run starts',
      'a search run could not be recorded',
      'the schedule is paused, so this tick is skipped',
      'the schedule could not read whether it is paused, so this tick is skipped',
      'the times of the schedule changed'
    ])
    for (const line of out.lines) {
      expect(line['time']).toEqual(expect.any(Number))
    }
    // A second "time" in a line would be hidden by the parser, so the text is checked too
    for (const text of out.text) {
      expect(text.match(/"time":/g)).toHaveLength(1)
    }
    expect(out.lines.filter((line) => line['scheduledAt'] === '07:00')).toHaveLength(7)
  })
})
