/** One part of a topic that a post shows in parts (the local topic: the cities and their councils, the systemic changes). */
export interface TopicPart {
  readonly id: string
  readonly name: string
}

/**
 * One group of the owner-edited topic list. The topics are data of the owner's file, not constants: `id` names the topic in the
 * store, `name` is what a post shows, and `parts` is empty unless the post shows the topic in parts.
 */
export interface Topic {
  readonly id: string
  readonly name: string
  readonly parts: readonly TopicPart[]
}
