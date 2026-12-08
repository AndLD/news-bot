import type { RetentionPass } from '../../application/post/delete-expired-posts'
import { JobSchedule } from './job-schedule'
import type { ScheduleLog } from './search-schedule'

/** When the retention job looks for expired posts: at the start of every hour. */
export const RETENTION_PATTERN = '0 * * * *'

/** What a tick starts: one pass of the retention job, or nothing (undefined) while a run is being cleared (task 6.17). */
export interface RetentionJob {
  run(): Promise<RetentionPass> | undefined
}

export interface RetentionScheduleOptions {
  /** The switch: a disabled schedule never arms. */
  readonly enabled: boolean
  readonly job: RetentionJob
  readonly log: ScheduleLog
}

/** Runs the retention job every hour (task 5.2); a tick while a run is being cleared is skipped and logged, and the next one finds the same posts. */
export class RetentionSchedule extends JobSchedule {
  constructor({ enabled, job, log }: RetentionScheduleOptions) {
    super({
      enabled,
      log,
      pattern: RETENTION_PATTERN,
      name: 'retention',
      run: async () => {
        const pass = job.run()
        if (pass === undefined) {
          log.warn({}, 'a search run is being cleared, so this retention pass is skipped')
        }
        return pass
      }
    })
  }
}
