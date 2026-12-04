import type { CandidateRecord } from '../../domain/candidate-record'

/** The store of the candidates of the search runs (issue I-11); a failure of the store is a `StoreFailed`. */
export interface CandidateRepository {
  /** Stores the records of one run. */
  addMany(records: readonly CandidateRecord[]): Promise<void>
  /** The records of a run, in the order the run found the candidates. */
  ofRun(runId: string): Promise<readonly CandidateRecord[]>
  /**
   * The hosts of the candidates the selection kept (kept, same event or taken) in the recorded runs: for each host, the runs that kept one
   * and the topics (`topic` or `topic/part`) they were kept in (task 8.5).
   */
  keptHosts(): Promise<
    readonly { readonly domain: string; readonly runIds: readonly string[]; readonly topics: readonly string[] }[]
  >
  /** Deletes the records recorded before `cutoff`; returns how many it deleted. */
  deleteRecordedBefore(cutoff: Date): Promise<number>
}
