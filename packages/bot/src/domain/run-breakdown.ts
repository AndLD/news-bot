import { CandidateFate } from './candidate-fate'
import type { CandidateRecord } from './candidate-record'
import { placementKeyOf, type TopicPlacement } from './topic-placement'

/** What became of the candidates that the search of one topic found in a run (issue I-11). */
export interface TopicBreakdown {
  readonly searchTopic: TopicPlacement
  readonly found: number
  readonly sameLinks: number
  readonly outOfScope: number
  readonly excluded: number
  /** The selection's answer gave no judgement of them (I-29). */
  readonly unjudged: number
  /** Kept by the selection: the same events and the taken ones among them. */
  readonly kept: number
  readonly sameEvents: number
  readonly taken: number
  /** How many of the excluded ones each excluding group dropped (task 6.15), by group in the order the groups first appear. */
  readonly byGroup: Readonly<Record<string, number>>
  /** How many of the candidates each source found (task 8.1), by source id in the order the sources first appear; a candidate two sources found counts for both. */
  readonly bySource: Readonly<Record<string, number>>
}

/** The numbers of a breakdown, without what they are split by. */
export type BreakdownCounts = Omit<TopicBreakdown, 'searchTopic' | 'bySource' | 'byGroup'>

const NONE: BreakdownCounts = {
  found: 0,
  sameLinks: 0,
  outOfScope: 0,
  excluded: 0,
  unjudged: 0,
  kept: 0,
  sameEvents: 0,
  taken: 0
}

/** The counts a candidate of `fate` adds to its topic, besides being found. */
const COUNTED: Readonly<Record<CandidateFate, readonly (keyof BreakdownCounts)[]>> = {
  [CandidateFate.Found]: [],
  [CandidateFate.SameLink]: ['sameLinks'],
  [CandidateFate.Excluded]: ['excluded'],
  [CandidateFate.OutOfScope]: ['outOfScope'],
  [CandidateFate.Unjudged]: ['unjudged'],
  [CandidateFate.Kept]: ['kept'],
  [CandidateFate.SameEvent]: ['kept', 'sameEvents'],
  [CandidateFate.Taken]: ['kept', 'taken']
}

interface TopicTally {
  readonly searchTopic: TopicPlacement
  readonly counts: Record<keyof BreakdownCounts, number>
  readonly byGroup: Record<string, number>
  readonly bySource: Record<string, number>
}

function countIn(tally: Record<string, number>, key: string): void {
  tally[key] = (tally[key] ?? 0) + 1
}

/** The breakdown of a run by the topic whose search found each candidate, in the order the run found the topics' candidates. */
export function breakdownOf(records: readonly CandidateRecord[]): TopicBreakdown[] {
  const byTopic = new Map<string, TopicTally>()
  for (const record of [...records].sort((a, b) => a.index - b.index)) {
    const key = placementKeyOf(record.searchTopic)
    const entry = byTopic.get(key) ?? {
      searchTopic: record.searchTopic,
      counts: { ...NONE },
      byGroup: {},
      bySource: {}
    }
    entry.counts.found += 1
    for (const count of COUNTED[record.fate]) {
      entry.counts[count] += 1
    }
    if (record.fate === CandidateFate.Excluded) {
      countIn(entry.byGroup, record.group)
    }
    for (const sourceId of record.foundBy ?? []) {
      countIn(entry.bySource, sourceId)
    }
    byTopic.set(key, entry)
  }
  return [...byTopic.values()].map(({ searchTopic, counts, byGroup, bySource }) => ({
    searchTopic,
    ...counts,
    byGroup,
    bySource
  }))
}
