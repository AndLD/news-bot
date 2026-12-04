import { CandidateFate } from '../../../src/domain/candidate-fate'
import type { CandidateJudgement, CandidateRecord } from '../../../src/domain/candidate-record'
import type { TopicPlacement } from '../../../src/domain/topic-placement'

/** A record of the candidate `index` of the run `runId`, found by the search of `searchTopic`, with the judgement given. */
export function aCandidateRecord(
  index: number,
  searchTopic: TopicPlacement,
  judgement: CandidateJudgement = { fate: CandidateFate.Found },
  changes: Partial<Pick<CandidateRecord, 'runId' | 'recordedAt' | 'foundBy' | 'source'>> = {}
): CandidateRecord {
  return {
    runId: 'run-1',
    index,
    searchTopic,
    title: `Новина ${String(index)}`,
    link: `https://example.com/news/${String(index)}`,
    source: 'example.com',
    publishedAt: new Date('2026-12-01T09:00:00Z'),
    foundBy: ['tavily'],
    recordedAt: new Date('2026-12-01T10:00:00Z'),
    ...judgement,
    ...changes
  }
}
