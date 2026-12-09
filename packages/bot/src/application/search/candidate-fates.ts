import { CandidateFate } from '../../domain/candidate-fate'
import type { CandidateJudgement, CandidateRecord } from '../../domain/candidate-record'
import type { NewsCandidate } from '../../domain/news-candidate'
import type { SelectedCandidate } from '../../domain/selected-candidate'
import type { TopicPlacement } from '../../domain/topic-placement'
import type { Selection } from '../selection/select-news'

interface Entry {
  readonly index: number
  readonly searchTopic: TopicPlacement
  readonly candidate: NewsCandidate
  judgement: CandidateJudgement
}

/**
 * The fate of every candidate of one run (issue I-11), told stage by stage: each stage judges the candidates it was given, so a run that fails
 * keeps the fate each candidate had reached. The stages pass the candidates on as the same objects, which is how a candidate is known.
 */
export class CandidateFates {
  private readonly entries = new Map<NewsCandidate, Entry>()

  /** The candidates the search of `searchTopic` found, not yet judged. */
  found(searchTopic: TopicPlacement, candidates: readonly NewsCandidate[]): void {
    // Only the placement is recorded, never the words of the criteria
    const topic: TopicPlacement =
      searchTopic.partId === undefined
        ? { topicId: searchTopic.topicId }
        : { topicId: searchTopic.topicId, partId: searchTopic.partId }
    for (const candidate of candidates) {
      this.entries.set(candidate, {
        index: this.entries.size,
        searchTopic: topic,
        candidate,
        judgement: { fate: CandidateFate.Found }
      })
    }
  }

  /** Every found candidate but those of `unknown` has a link that another candidate or a stored news item has. */
  linksMatched(unknown: readonly NewsCandidate[]): void {
    const kept = new Set(unknown)
    for (const entry of this.entries.values()) {
      if (!kept.has(entry.candidate)) {
        entry.judgement = { fate: CandidateFate.SameLink }
      }
    }
  }

  /** What the selection made of each candidate. */
  selected(selection: Selection): void {
    for (const { candidate, placement, importance } of selection.kept) {
      this.judge(candidate, { fate: CandidateFate.Kept, placement, importance })
    }
    for (const { candidate, group } of selection.excluded) {
      this.judge(candidate, { fate: CandidateFate.Excluded, group })
    }
    for (const candidate of selection.outOfScope) {
      this.judge(candidate, { fate: CandidateFate.OutOfScope })
    }
    for (const candidate of selection.unjudged) {
      this.judge(candidate, { fate: CandidateFate.Unjudged })
    }
  }

  /** The kept candidates that are not among `stories` report an event that another candidate or a stored news item reports. */
  deduplicated(kept: readonly SelectedCandidate[], stories: readonly SelectedCandidate[]): void {
    const story = new Set(stories.map(({ candidate }) => candidate))
    for (const { candidate, placement, importance } of kept) {
      if (!story.has(candidate)) {
        this.judge(candidate, { fate: CandidateFate.SameEvent, placement, importance })
      }
    }
  }

  /** A story stored is taken; one the store refused has a link that a news item stored meanwhile has. */
  stored(story: SelectedCandidate, taken: boolean): void {
    const { candidate, placement, importance } = story
    this.judge(
      candidate,
      taken ? { fate: CandidateFate.Taken, placement, importance } : { fate: CandidateFate.SameLink }
    )
  }

  /** The records of the run's candidates, in the order the run found them. */
  records(runId: string, recordedAt: Date): CandidateRecord[] {
    return [...this.entries.values()].map(({ index, searchTopic, candidate, judgement }) => ({
      runId,
      index,
      searchTopic,
      title: candidate.title,
      link: candidate.link,
      source: candidate.source,
      publishedAt: candidate.publishedAt,
      foundBy: candidate.foundBy,
      recordedAt,
      ...judgement
    }))
  }

  private judge(candidate: NewsCandidate, judgement: CandidateJudgement): void {
    const entry = this.entries.get(candidate)
    if (entry !== undefined) {
      entry.judgement = judgement
    }
  }
}
