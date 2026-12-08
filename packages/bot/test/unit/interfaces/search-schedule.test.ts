import type { SchedulePause, ScheduledJob, ScheduledRun } from '../../../src/interfaces/scheduling/search-schedule'
import { SearchSchedule } from '../../../src/interfaces/scheduling/search-schedule'

const DEFAULT_TIMES = ['07:00', '16:00']

const finished = (id: string): ScheduledRun => ({ id, outcome: 'succeeded', counts: { found: 3, taken: 1 } })

class RecordingLog {
  readonly lines: { level: string; message: string; fields: object }[] = []
  info(fields: object, message: string): void {
    this.lines.push({ level: 'info', message, fields })
  }
  warn(fields: object, message: string): void {
    this.lines.push({ level: 'warn', message, fields })
  }
  error(fields: object, message: string): void {
    this.lines.push({ level: 'error', message, fields })
  }
  messages(level: string): string[] {
    return this.lines.filter((line) => line.level === level).map((line) => line.message)
  }
}

/** A job that starts nothing while its run works, as the runner does. */
function exclusive(run: () => Promise<ScheduledRun>): ScheduledJob {
  let working = false
  return {
    start: () => {
      if (working) {
        return undefined
      }
      working = true
      const started = run()
      const release = (): void => {
        working = false
      }
      started.then(release, release)
      return started
    }
  }
}

const running: SchedulePause = { isPaused: () => Promise.resolve(false) }

describe('the search schedule', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  const scheduleOf = (
    run: () => Promise<ScheduledRun>,
    log = new RecordingLog(),
    times = DEFAULT_TIMES,
    pause = running
  ): { schedule: SearchSchedule; log: RecordingLog } => ({
    schedule: new SearchSchedule({ times, job: exclusive(run), pause, log }),
    log
  })

  const upcoming = (schedule: SearchSchedule, from: string, count: number): string[] => {
    const times: string[] = []
    let at = new Date(from)
    for (let index = 0; index < count; index++) {
      const next = schedule.nextRunAfter(at)
      if (next === undefined) {
        break
      }
      times.push(next.toISOString())
      at = next
    }
    return times
  }

  it('runs at 07:00 and 16:00 Kyiv time, which is an hour later in UTC after the clocks go back', () => {
    const { schedule } = scheduleOf(() => Promise.resolve(finished('r')))

    expect(upcoming(schedule, '2026-10-24T00:00:00Z', 4)).toEqual([
      '2026-10-24T04:00:00.000Z',
      '2026-10-24T13:00:00.000Z',
      '2026-10-25T05:00:00.000Z',
      '2026-10-25T14:00:00.000Z'
    ])
  })

  it('runs an hour earlier in UTC after the clocks go forward', () => {
    const { schedule } = scheduleOf(() => Promise.resolve(finished('r')))

    expect(upcoming(schedule, '2026-03-28T00:00:00Z', 4)).toEqual([
      '2026-03-28T05:00:00.000Z',
      '2026-03-28T14:00:00.000Z',
      '2026-03-29T04:00:00.000Z',
      '2026-03-29T13:00:00.000Z'
    ])
  })

  it('has no next run when no time is configured', () => {
    const { schedule } = scheduleOf(() => Promise.resolve(finished('r')), new RecordingLog(), [])

    expect(schedule.nextRunAfter(new Date('2026-12-01T00:00:00Z'))).toBeUndefined()
  })

  it('starts a run at each time and logs its outcome', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r1')))
    const { schedule, log } = scheduleOf(run)
    schedule.start()

    await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)
    expect(run).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(9 * 60 * 60 * 1000)

    expect(run).toHaveBeenCalledTimes(2)
    expect(log.messages('info')).toContain('a search run finished')
    await schedule.stop()
  })

  it('skips and logs a tick while a run is still working', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    let finish: (run: ScheduledRun) => void = () => undefined
    const run = jest.fn(() => new Promise<ScheduledRun>((resolve) => (finish = resolve)))
    const { schedule, log } = scheduleOf(run)
    schedule.start()

    await jest.advanceTimersByTimeAsync(15 * 60 * 60 * 1000)

    expect(run).toHaveBeenCalledTimes(1)
    expect(log.messages('warn')).toEqual(['a search run is still working, so this tick is skipped'])
    finish(finished('r1'))
    await schedule.stop()
  })

  it('logs a run that fails to be recorded and runs again at the next time', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn().mockRejectedValueOnce(new Error('the store is down')).mockResolvedValue(finished('r2'))
    const { schedule, log } = scheduleOf(run)
    schedule.start()

    await jest.advanceTimersByTimeAsync(15 * 60 * 60 * 1000)

    expect(log.messages('error')).toEqual(['a search run could not be recorded'])
    expect(run).toHaveBeenCalledTimes(2)
    await schedule.stop()
  })

  it('starts each time once when it is started twice', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r')))
    const { schedule } = scheduleOf(run)
    schedule.start()
    schedule.start()

    await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)

    expect(run).toHaveBeenCalledTimes(1)
    await schedule.stop()
  })

  it('starts no run after it is stopped', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r')))
    const { schedule } = scheduleOf(run)
    schedule.start()
    await schedule.stop()

    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)

    expect(run).not.toHaveBeenCalled()
  })

  it('skips the ticks while it is paused and runs again once it is resumed', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r')))
    let paused = true
    const { schedule, log } = scheduleOf(run, new RecordingLog(), DEFAULT_TIMES, {
      isPaused: () => Promise.resolve(paused)
    })
    schedule.start()

    await jest.advanceTimersByTimeAsync(15 * 60 * 60 * 1000)
    expect(run).not.toHaveBeenCalled()
    expect(log.messages('info')).toEqual([
      'the schedule is paused, so this tick is skipped',
      'the schedule is paused, so this tick is skipped'
    ])

    paused = false
    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
    expect(run).toHaveBeenCalledTimes(2)
    await schedule.stop()
  })

  it('skips and logs a tick when it cannot read whether it is paused', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r')))
    const { schedule, log } = scheduleOf(run, new RecordingLog(), DEFAULT_TIMES, {
      isPaused: () => Promise.reject(new Error('the store is down'))
    })
    schedule.start()

    await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)

    expect(run).not.toHaveBeenCalled()
    expect(log.messages('error')).toEqual(['the schedule could not read whether it is paused, so this tick is skipped'])
    await schedule.stop()
  })

  it('starts no run when it is stopped while a tick reads the switch', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r')))
    let answer: (paused: boolean) => void = () => undefined
    const { schedule } = scheduleOf(run, new RecordingLog(), DEFAULT_TIMES, {
      isPaused: () => new Promise<boolean>((resolve) => (answer = resolve))
    })
    schedule.start()
    await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)

    const stopping = schedule.stop()
    answer(false)
    await stopping

    expect(run).not.toHaveBeenCalled()
  })
  it('logs the time of day of a tick as scheduledAt, and never as time, which the logger writes itself', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
    const run = jest.fn(() => Promise.resolve(finished('r1')))
    const { schedule, log } = scheduleOf(run)
    schedule.start()

    await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)
    await schedule.stop()

    expect(log.lines.map((line) => line.fields)).toEqual([
      { scheduledAt: '07:00' },
      { scheduledAt: '07:00', runId: 'r1', outcome: 'succeeded', counts: { found: 3, taken: 1 } }
    ])
  })

  describe('a change of the times', () => {
    // 00:00 UTC is 02:00 in Kyiv; 03:00 in Kyiv is an hour later, and 07:00 five hours later
    it('arms the new times at once and drops the old ones, and logs it', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
      const run = jest.fn(() => Promise.resolve(finished('r')))
      const { schedule, log } = scheduleOf(run)
      schedule.start()

      schedule.reschedule(['03:00'])
      expect(log.lines).toContainEqual({
        level: 'info',
        message: 'the times of the schedule changed',
        fields: { schedule: ['03:00'] }
      })
      await jest.advanceTimersByTimeAsync(60 * 60 * 1000)
      expect(run).toHaveBeenCalledTimes(1)
      await jest.advanceTimersByTimeAsync(14 * 60 * 60 * 1000)
      expect(run).toHaveBeenCalledTimes(1)
      await schedule.stop()
    })

    it('lets a run that is working finish', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
      let finish: (run: ScheduledRun) => void = () => undefined
      const run = jest.fn(() => new Promise<ScheduledRun>((resolve) => (finish = resolve)))
      const { schedule, log } = scheduleOf(run)
      schedule.start()
      await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000)

      schedule.reschedule(['23:00'])
      finish(finished('r1'))
      await schedule.stop()

      expect(log.messages('info')).toContain('a search run finished')
    })

    it('before the start only replaces the times it arms', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
      const run = jest.fn(() => Promise.resolve(finished('r')))
      const { schedule, log } = scheduleOf(run)
      schedule.reschedule(['03:00'])
      expect(run).not.toHaveBeenCalled()
      expect(log.lines).toEqual([])
      expect(upcoming(schedule, '2026-12-01T00:00:00Z', 1)).toEqual(['2026-12-01T01:00:00.000Z'])

      schedule.start()
      await jest.advanceTimersByTimeAsync(60 * 60 * 1000)
      expect(run).toHaveBeenCalledTimes(1)
      await schedule.stop()
    })

    it('after a stop arms nothing', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z') })
      const run = jest.fn(() => Promise.resolve(finished('r')))
      const { schedule } = scheduleOf(run)
      schedule.start()
      await schedule.stop()

      schedule.reschedule(['03:00'])
      await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
      expect(run).not.toHaveBeenCalled()
    })
  })
})
