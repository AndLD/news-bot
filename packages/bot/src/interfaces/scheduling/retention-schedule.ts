import type { RetentionPass } from '../../application/post/delete-expired-posts'
import { JobSchedule } from './job-schedule'
import type { ScheduleLog } from './search-schedule'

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

/** Runs the retention job every hour (task 5.2). */
export class RetentionSchedule extends JobSchedule {
  constructor({ enabled, job, log }: RetentionScheduleOptions) {
    super({ enabled, log, pattern: RETENTION_PATTERN, name: 'retention', run: () => job.run() })
  }
}
