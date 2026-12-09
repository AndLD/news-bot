import { breakdownOf, type TopicBreakdown } from '../../domain/run-breakdown'
import type { SearchRun } from '../../domain/search-run'
import type { CandidateRepository } from '../ports/candidate-repository'
import type { SearchRunRepository } from '../ports/search-run-repository'

/** What the breakdown of a run found. */
export const BreakdownOutcome = {
  /** No run was ever started. */
  NoRun: 'noRun',
  /** No run has the id asked for. */
  NotFound: 'notFound',
  /** The run, and its breakdown by topic; empty when none of its candidates is recorded. */
  Found: 'found'
} as const

export type BreakdownOutcome = (typeof BreakdownOutcome)[keyof typeof BreakdownOutcome]

export type BreakdownResult =
  | { readonly outcome: typeof BreakdownOutcome.NoRun }
  | { readonly outcome: typeof BreakdownOutcome.NotFound; readonly runId: string }
  | {
      readonly outcome: typeof BreakdownOutcome.Found
      readonly run: SearchRun
      readonly topics: readonly TopicBreakdown[]
    }

export interface RunBreakdownsDependencies {
  readonly runs: Pick<SearchRunRepository, 'findById' | 'latest'>
  readonly candidates: Pick<CandidateRepository, 'ofRun'>
}

/** The breakdown of a search run by the topic whose search found each candidate, from the stored records (issue I-11). */
export class RunBreakdowns {
  constructor(private readonly deps: RunBreakdownsDependencies) {}

  /** The breakdown of the run `runId`, or of the run that started last when `runId` is undefined. Throws `StoreFailed`. */
  async of(runId: string | undefined): Promise<BreakdownResult> {
    const run = runId === undefined ? await this.deps.runs.latest() : await this.deps.runs.findById(runId)
    if (run === undefined) {
      return runId === undefined ? { outcome: BreakdownOutcome.NoRun } : { outcome: BreakdownOutcome.NotFound, runId }
    }
    return { outcome: BreakdownOutcome.Found, run, topics: breakdownOf(await this.deps.candidates.ofRun(run.id)) }
  }
}
