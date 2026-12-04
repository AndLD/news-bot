import type { CandidateRecord } from '../../domain/candidate-record'
import { retentionCutoff } from '../../domain/retention-cutoff'
import type { CandidateRepository } from '../ports/candidate-repository'
import type { Clock } from '../ports/clock'

/** The part of the logger the recording writes to. */
export interface RecordCandidatesLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface RecordCandidatesOptions {
  readonly store: Pick<CandidateRepository, 'addMany' | 'deleteRecordedBefore'>
  readonly clock: Clock
  readonly log: RecordCandidatesLog
  /** The switch `RECORD_CANDIDATES`: off, a run records no candidate. */
  readonly recording: boolean
  /** The age in days of the records the clean-up deletes; undefined while the clean-up is off (`CANDIDATES_CLEANUP_ENABLED`). */
  readonly cleanupDays: number | undefined
}

/**
 * Records the candidates of a run, then deletes the records older than the clean-up age when the clean-up is on (issue I-11). The records
 * only explain a run, so a store that fails here is logged as a warning and never fails the run or its post.
 */
export class RecordCandidates {
  constructor(private readonly options: RecordCandidatesOptions) {}

  async record(runId: string, records: readonly CandidateRecord[]): Promise<void> {
    const { store, clock, log, recording, cleanupDays } = this.options
    if (recording && records.length > 0) {
      try {
        await store.addMany(records)
      } catch (error) {
        log.warn({ err: error, runId }, 'the candidates of a search run could not be recorded')
      }
    }
    if (cleanupDays !== undefined) {
      try {
        const deleted = await store.deleteRecordedBefore(retentionCutoff(clock.now(), cleanupDays))
        log.info({ runId, deleted }, 'the old candidate records were cleaned up')
      } catch (error) {
        log.warn({ err: error, runId }, 'the old candidate records could not be cleaned up')
      }
    }
  }
}
