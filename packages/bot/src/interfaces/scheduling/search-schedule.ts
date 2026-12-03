import { Cron } from 'croner'

/** The time zone the schedule is read in, whatever the zone of the machine. */
export const SCHEDULE_TIME_ZONE = 'Europe/Kyiv'

/** The part of a finished run the schedule logs. */
export interface ScheduledRun {
  readonly id: string
  readonly outcome: string
  readonly counts: { readonly found: number; readonly taken: number }
}

/** What a tick starts: a search run, unless one is already working (a scheduled or a manual one). */
export interface ScheduledJob {
  /** The promise of the run, or undefined when a run is already working and nothing started. */
  start(): Promise<ScheduledRun> | undefined
}

/** The switch an administrator pauses and resumes the schedule with. */
export interface SchedulePause {
  isPaused(): Promise<boolean>
}

/** The part of the logger the schedule writes to. */
export interface ScheduleLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
  error(fields: object, message: string): void
}

export interface SearchScheduleOptions {
  /** The times of day, HH:MM, in Kyiv time. */
  readonly times: readonly string[]
  readonly job: ScheduledJob
  readonly pause: SchedulePause
  readonly log: ScheduleLog
}

/**
 * Starts the search runs at the configured times of day in Kyiv time, one at a time: a tick that finds a run still working is skipped and
 * logged, not queued, and so is a tick while the schedule is paused (task 6.5). The failure of a run is logged and never stops the schedule.
 */
export class SearchSchedule {
  private crons: Cron[] = []
  private readonly ticks = new Set<Promise<void>>()

  constructor(private readonly options: SearchScheduleOptions) {}

  /** Arms every time of day; the next tick is the next such time. Starting a started schedule does nothing. */
  start(): void {
    if (this.crons.length > 0) {
      return
    }
    this.crons = this.options.times.map(
      (time) =>
        new Cron(cronPatternOf(time), { timezone: SCHEDULE_TIME_ZONE }, () => {
          this.tick(time)
        })
    )
  }

  /** Disarms the schedule and waits for the ticks in progress and the runs they started. */
  async stop(): Promise<void> {
    for (const cron of this.crons) {
      cron.stop()
    }
    this.crons = []
    await Promise.all(this.ticks)
  }

  /** The next time after `from` that a run starts, or undefined when no time is configured. */
  nextRunAfter(from: Date): Date | undefined {
    const upcoming = this.options.times
      .map((time) => new Cron(cronPatternOf(time), { timezone: SCHEDULE_TIME_ZONE }).nextRun(from))
      .filter((next): next is Date => next !== null)
    return upcoming.length === 0 ? undefined : new Date(Math.min(...upcoming.map((time) => time.getTime())))
  }

  private tick(time: string): void {
    const ticking = this.runOnce(time).finally(() => {
      this.ticks.delete(ticking)
    })
    this.ticks.add(ticking)
  }

  private async runOnce(time: string): Promise<void> {
    const { job, log } = this.options
    if (!(await this.mayRun(time))) {
      return
    }
    const working = job.start()
    if (working === undefined) {
      log.warn({ time }, 'a search run is still working, so this tick is skipped')
      return
    }
    log.info({ time }, 'a search run starts')
    try {
      const run = await working
      log.info({ time, runId: run.id, outcome: run.outcome, counts: run.counts }, 'a search run finished')
    } catch (error) {
      log.error({ time, err: error }, 'a search run could not be recorded')
    }
  }

  /** Whether the tick starts a run: not after a stop, not while paused, and not when the switch cannot be read. */
  private async mayRun(time: string): Promise<boolean> {
    const { pause, log } = this.options
    let paused: boolean
    try {
      paused = await pause.isPaused()
    } catch (error) {
      log.error({ time, err: error }, 'the schedule could not read whether it is paused, so this tick is skipped')
      return false
    }
    if (paused) {
      log.info({ time }, 'the schedule is paused, so this tick is skipped')
      return false
    }
    return this.crons.length > 0
  }
}

/** The cron pattern of a time of day: minute, hour, every day. */
function cronPatternOf(time: string): string {
  return `${String(Number(time.slice(3, 5)))} ${String(Number(time.slice(0, 2)))} * * *`
}
