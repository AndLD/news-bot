import type { CandidateRecord } from '../../domain/candidate-record'

/** The store of the candidates of the search runs (issue I-11); a failure of the store is a `StoreFailed`. */
export interface CandidateRepository {
  /** Stores the records of one run. */
  addMany(records: readonly CandidateRecord[]): Promise<void>
  /** The records of a run, in the order the run found the candidates. */
  ofRun(runId: string): Promise<readonly CandidateRecord[]>
  /** Deletes the records recorded before `cutoff`; returns how many it deleted. */
  deleteRecordedBefore(cutoff: Date): Promise<number>
}
