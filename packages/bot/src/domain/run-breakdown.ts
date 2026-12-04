import { CandidateFate } from './candidate-fate'
import type { CandidateRecord } from './candidate-record'
import { placementKeyOf, type TopicPlacement } from './topic-placement'

/** What became of the candidates that the search of one topic found in a run (issue I-11). */
export interface TopicBreakdown {
  readonly searchTopic: TopicPlacement
  readonly found: number
  readonly sameLinks: number
  /** Kept by the selection: the same events and the taken ones among them. */
  readonly kept: number
  readonly excluded: number
  readonly outOfScope: number
  readonly sameEvents: number
  readonly taken: number
}

type Counts = Omit<TopicBreakdown, 'searchTopic'>

const NONE: Counts = { found: 0, sameLinks: 0, kept: 0, excluded: 0, outOfScope: 0, sameEvents: 0, taken: 0 }

/** The counts a candidate of `fate` adds to its topic, besides being found. */
const COUNTED: Readonly<Record<CandidateFate, readonly (keyof Counts)[]>> = {
  [CandidateFate.Found]: [],
  [CandidateFate.SameLink]: ['sameLinks'],
  [CandidateFate.Excluded]: ['excluded'],
  [CandidateFate.OutOfScope]: ['outOfScope'],
  [CandidateFate.Kept]: ['kept'],
  [CandidateFate.SameEvent]: ['kept', 'sameEvents'],
  [CandidateFate.Taken]: ['kept', 'taken']
}

/** The breakdown of a run by the topic whose search found each candidate, in the order the run found the topics' candidates. */
export function breakdownOf(records: readonly CandidateRecord[]): TopicBreakdown[] {
  const byTopic = new Map<string, { searchTopic: TopicPlacement; counts: Record<keyof Counts, number> }>()
  for (const record of [...records].sort((a, b) => a.index - b.index)) {
    const key = placementKeyOf(record.searchTopic)
    const entry = byTopic.get(key) ?? { searchTopic: record.searchTopic, counts: { ...NONE } }
    entry.counts.found += 1
    for (const count of COUNTED[record.fate]) {
      entry.counts[count] += 1
    }
    byTopic.set(key, entry)
  }
  return [...byTopic.values()].map(({ searchTopic, counts }) => ({ searchTopic, ...counts }))
}
