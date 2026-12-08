import { Cron } from 'croner'

import { SCHEDULE_TIME_ZONE, type ScheduleLog } from './search-schedule'

/** When the outlets due a search of their feed are looked for (task 8.8): every hour, between the passes of retention. */
export const FEED_SEARCH_PATTERN = '30 * * * *'

export interface JobScheduleOptions {
  /** The switch: a disabled schedule never arms. */
  readonly enabled: boolean
  /** When it ticks, as a cron pattern in the time zone of the schedule. */
  readonly pattern: string
  /** What the log calls a pass of the job. */
  readonly name: string
  /** One pass; what it did is logged, nothing for a pass that had nothing to say. */
  readonly run: () => Promise<object | undefined>
  readonly log: ScheduleLog
}

/**
 * Runs a job on a cron pattern, one pass at a time: a tick that finds the previous pass still working is skipped and logged. The failure of a
 * pass is logged and never stops the schedule. With the switch off it does nothing.
 */
export class JobSchedule {
  private cron: Cron | undefined
  private working: Promise<void> | undefined

  constructor(private readonly options: JobScheduleOptions) {}

  /** Arms the schedule; starting a started or a disabled schedule does nothing. */
  start(): void {
    if (!this.options.enabled || this.cron !== undefined) {
      return
    }
    this.cron = new Cron(this.options.pattern, { timezone: SCHEDULE_TIME_ZONE }, () => {
      this.tick()
    })
  }

  /** Disarms the schedule and waits for the pass that is working, if any. */
  async stop(): Promise<void> {
    this.cron?.stop()
    this.cron = undefined
    await this.working
  }

  private tick(): void {
    if (this.working !== undefined) {
      this.options.log.warn({}, `a ${this.options.name} pass is still working, so this tick is skipped`)
      return
    }
    this.working = this.runOnce().finally(() => {
      this.working = undefined
    })
  }

  private async runOnce(): Promise<void> {
    const { name, run, log } = this.options
    try {
      const pass = await run()
      if (pass !== undefined) {
        log.info({ ...pass }, `a ${name} pass finished`)
      }
    } catch (error) {
      log.error({ err: error }, `a ${name} pass failed`)
    }
  }
}
