import { Cron } from 'croner'

/** The time zone the schedule is read in, whatever the zone of the machine. */
export const SCHEDULE_TIME_ZONE = 'Europe/Kyiv'

/** The part of a finished run the schedule logs. */
export interface ScheduledRun {
  readonly id: string
  readonly outcome: string
  readonly counts: { readonly found: number; readonly taken: number }
}

/** What a tick starts: the search run. */
export interface ScheduledJob {
  run(): Promise<ScheduledRun>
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
  readonly log: ScheduleLog
}

/**
 * Starts the search runs at the configured times of day in Kyiv time, one at a time: a tick that finds the previous run still working is
 * skipped and logged, not queued. The failure of a run is logged and never stops the schedule.
 */
export class SearchSchedule {
  private crons: Cron[] = []
  private working: Promise<void> | undefined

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

  /** Disarms the schedule and waits for the run that is working, if any. */
  async stop(): Promise<void> {
    for (const cron of this.crons) {
      cron.stop()
    }
    this.crons = []
    await this.working
  }

  /** The next time after `from` that a run starts, or undefined when no time is configured. */
  nextRunAfter(from: Date): Date | undefined {
    const upcoming = this.options.times
      .map((time) => new Cron(cronPatternOf(time), { timezone: SCHEDULE_TIME_ZONE }).nextRun(from))
      .filter((next): next is Date => next !== null)
    return upcoming.length === 0 ? undefined : new Date(Math.min(...upcoming.map((time) => time.getTime())))
  }

  private tick(time: string): void {
    if (this.working !== undefined) {
      this.options.log.warn({ time }, 'a search run is still working, so this tick is skipped')
      return
    }
    this.working = this.runOnce(time).finally(() => {
      this.working = undefined
    })
  }

  private async runOnce(time: string): Promise<void> {
    const { job, log } = this.options
    log.info({ time }, 'a search run starts')
    try {
      const run = await job.run()
      log.info({ time, runId: run.id, outcome: run.outcome, counts: run.counts }, 'a search run finished')
    } catch (error) {
      log.error({ time, err: error }, 'a search run could not be recorded')
    }
  }
}

/** The cron pattern of a time of day: minute, hour, every day. */
function cronPatternOf(time: string): string {
  return `${String(Number(time.slice(3, 5)))} ${String(Number(time.slice(0, 2)))} * * *`
}
