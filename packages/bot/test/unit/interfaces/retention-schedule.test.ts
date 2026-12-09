import { Cron } from 'croner'

import type { RetentionPass } from '../../../src/application/post/delete-expired-posts'
import { RETENTION_PATTERN, RetentionSchedule } from '../../../src/interfaces/scheduling/retention-schedule'

const pass: RetentionPass = { expired: 2, deleted: 2, failed: 0 }
const HOUR = 60 * 60 * 1000

class RecordingLog {
  readonly lines: { level: string; message: string }[] = []
  info(_fields: object, message: string): void {
    this.lines.push({ level: 'info', message })
  }
  warn(_fields: object, message: string): void {
    this.lines.push({ level: 'warn', message })
  }
  error(_fields: object, message: string): void {
    this.lines.push({ level: 'error', message })
  }
  messages(level: string): string[] {
    return this.lines.filter((line) => line.level === level).map((line) => line.message)
  }
}

describe('the retention schedule', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('looks for expired posts at the start of every hour', () => {
    const times = new Cron(RETENTION_PATTERN, { timezone: 'Europe/Kyiv' }).nextRuns(3, new Date('2026-12-05T08:20:00Z'))
    expect(times.map((time) => time.toISOString())).toEqual([
      '2026-12-05T09:00:00.000Z',
      '2026-12-05T10:00:00.000Z',
      '2026-12-05T11:00:00.000Z'
    ])
  })

  it('runs a pass every hour and logs it', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const run = jest.fn(() => Promise.resolve(pass))
    const log = new RecordingLog()
    const schedule = new RetentionSchedule({ enabled: true, job: { run }, log })
    schedule.start()
    schedule.start()

    await jest.advanceTimersByTimeAsync(2 * HOUR)

    expect(run).toHaveBeenCalledTimes(2)
    expect(log.messages('info')).toEqual(['a retention pass finished', 'a retention pass finished'])
    await schedule.stop()
  })

  it('never runs when it is turned off', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const run = jest.fn(() => Promise.resolve(pass))
    const schedule = new RetentionSchedule({ enabled: false, job: { run }, log: new RecordingLog() })
    schedule.start()

    await jest.advanceTimersByTimeAsync(5 * HOUR)

    expect(run).not.toHaveBeenCalled()
    await schedule.stop()
  })

  it('runs no pass after it is stopped', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const run = jest.fn(() => Promise.resolve(pass))
    const schedule = new RetentionSchedule({ enabled: true, job: { run }, log: new RecordingLog() })
    schedule.start()
    await schedule.stop()

    await jest.advanceTimersByTimeAsync(3 * HOUR)

    expect(run).not.toHaveBeenCalled()
  })

  it('skips and logs a tick while a pass is still working', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    let finish: (pass: RetentionPass) => void = () => undefined
    const run = jest.fn(() => new Promise<RetentionPass>((resolve) => (finish = resolve)))
    const log = new RecordingLog()
    const schedule = new RetentionSchedule({ enabled: true, job: { run }, log })
    schedule.start()

    await jest.advanceTimersByTimeAsync(2 * HOUR)

    expect(run).toHaveBeenCalledTimes(1)
    expect(log.messages('warn')).toEqual(['a retention pass is still working, so this tick is skipped'])
    finish(pass)
    await schedule.stop()
  })

  it('logs a pass that fails and runs again the next hour', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const run = jest.fn().mockRejectedValueOnce(new Error('the store is down')).mockResolvedValue(pass)
    const log = new RecordingLog()
    const schedule = new RetentionSchedule({ enabled: true, job: { run }, log })
    schedule.start()

    await jest.advanceTimersByTimeAsync(2 * HOUR)

    expect(log.messages('error')).toEqual(['a retention pass failed'])
    expect(run).toHaveBeenCalledTimes(2)
    await schedule.stop()
  })

  it('skips and logs a pass while a run is being cleared, and makes the next one (task 6.17)', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-05T08:20:00Z') })
    const run = jest
      .fn<Promise<RetentionPass> | undefined, []>(() => Promise.resolve(pass))
      .mockReturnValueOnce(undefined)
    const log = new RecordingLog()
    const schedule = new RetentionSchedule({ enabled: true, job: { run }, log })
    schedule.start()

    await jest.advanceTimersByTimeAsync(2 * HOUR)
    await schedule.stop()

    expect(log.lines).toEqual([
      { level: 'warn', message: 'a search run is being cleared, so this retention pass is skipped' },
      { level: 'info', message: 'a retention pass finished' }
    ])
  })
})
