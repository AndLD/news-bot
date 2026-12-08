import type { CandidateFate } from './candidate-fate'
import type { TopicPlacement } from './topic-placement'

/** What every record of a candidate holds: the run, the search that found it, what the search said of it, and when it was recorded. */
export interface CandidateRecordBase {
  readonly runId: string
  /** The order of the candidate among those the run found, from 0. */
  readonly index: number
  /** The topic (and part) of the criteria whose search found the candidate. */
  readonly searchTopic: TopicPlacement
  readonly title: string
  readonly link: string
  readonly source: string
  readonly publishedAt: Date
  /** The ids of the sources that found the candidate (task 8.1); absent from the records of the runs before it. */
  readonly foundBy?: readonly string[]
  readonly recordedAt: Date
}

/**
 * What became of a candidate: an excluded one has the group of the excluding topic, and one the selection kept has the topic and the
 * importance the model gave.
 */
export type CandidateJudgement =
  | {
      readonly fate:
        | typeof CandidateFate.Found
        | typeof CandidateFate.SameLink
        | typeof CandidateFate.OutOfScope
        | typeof CandidateFate.Unjudged
    }
  | { readonly fate: typeof CandidateFate.Excluded; readonly group: string }
  | {
      readonly fate: typeof CandidateFate.Kept | typeof CandidateFate.SameEvent | typeof CandidateFate.Taken
      readonly placement: TopicPlacement
      readonly importance: number
    }

/** One candidate of a search run and what became of it (issue I-11); kept apart from the news items, which the deduplication knows. */
export type CandidateRecord = CandidateRecordBase & CandidateJudgement
