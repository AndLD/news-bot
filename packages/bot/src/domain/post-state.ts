/** The states of a post: composed from a run's news items, then published or rejected; a published post is later deleted. */
export const PostState = {
  Composed: 'composed',
  Published: 'published',
  Rejected: 'rejected',
  Deleted: 'deleted'
} as const

export type PostState = (typeof PostState)[keyof typeof PostState]
