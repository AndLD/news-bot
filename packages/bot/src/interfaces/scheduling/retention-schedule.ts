import { Cron } from 'croner'

import type { RetentionPass } from '../../application/post/delete-expired-posts'
import { SCHEDULE_TIME_ZONE, type ScheduleLog } from './search-schedule'

/** When the retention job looks for expired posts: at the start of every hour. */
export const RETENTION_PATTERN = '0 * * * *'

/** What a tick starts: one pass of the retention job. */
export interface RetentionJob {
  run(): Promise<RetentionPass>
}

export interface RetentionScheduleOptions {
  /** The switch: a disabled schedule never arms. */
  readonly enabled: boolean
  readonly job: RetentionJob
  readonly log: ScheduleLog
}

/**
 * Runs the retention job every hour, one pass at a time: a tick that finds the previous pass still working is skipped and logged. The failure
 * of a pass is logged and never stops the schedule. With the switch off it does nothing.
 */
export class RetentionSchedule {
  private cron: Cron | undefined
  private working: Promise<void> | undefined

  constructor(private readonly options: RetentionScheduleOptions) {}

  /** Arms the schedule; starting a started or a disabled schedule does nothing. */
  start(): void {
    if (!this.options.enabled || this.cron !== undefined) {
      return
    }
    this.cron = new Cron(RETENTION_PATTERN, { timezone: SCHEDULE_TIME_ZONE }, () => {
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
      this.options.log.warn({}, 'a retention pass is still working, so this tick is skipped')
      return
    }
    this.working = this.runOnce().finally(() => {
      this.working = undefined
    })
  }

  private async runOnce(): Promise<void> {
    const { job, log } = this.options
    try {
      const pass = await job.run()
      log.info({ ...pass }, 'a retention pass finished')
    } catch (error) {
      log.error({ err: error }, 'a retention pass failed')
    }
  }
}
