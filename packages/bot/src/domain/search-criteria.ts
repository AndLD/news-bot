import type { Topic } from './topic'
import type { TopicPlacement } from './topic-placement'

/** The words of one topic to include (or of one part, for a topic shown in parts). */
export interface IncludedTopic extends TopicPlacement {
  readonly words: readonly string[]
}

/** A group of words that exclude an item about them, even when it matches a topic. */
export interface ExcludedGroup {
  readonly group: string
  readonly words: readonly string[]
}

/** The search criteria the owner edits: the geographic scope, the topics to include and the words that exclude an item. */
export interface SearchCriteria {
  readonly scope: string
  readonly include: readonly IncludedTopic[]
  readonly exclude: readonly ExcludedGroup[]
}

const placementKey = (placement: TopicPlacement): string =>
  placement.partId === undefined ? placement.topicId : `${placement.topicId}/${placement.partId}`

/**
 * The places where the criteria and the topic list disagree: the topics to include are the same groups as the topic list, so every topic
 * (every part of a topic shown in parts) has its words once, and the criteria name no other. Empty when they agree.
 */
export function criteriaMismatches(criteria: SearchCriteria, topics: readonly Topic[]): string[] {
  const expected = topics.flatMap((topic) =>
    topic.parts.length === 0
      ? [placementKey({ topicId: topic.id })]
      : topic.parts.map((part) => placementKey({ topicId: topic.id, partId: part.id }))
  )
  const named = criteria.include.map(placementKey)
  return [
    ...expected.filter((key) => !named.includes(key)).map((key) => `the topic "${key}" has no words to include`),
    ...named.filter((key) => !expected.includes(key)).map((key) => `"${key}" is not a topic of the topic list`),
    ...named
      .filter((key, index) => named.indexOf(key) !== index)
      .map((key) => `the topic "${key}" has its words more than once`)
  ]
}
