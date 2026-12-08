/** How a feed the source `rss` reads fared (task 8.8), by its address: when it last answered and failed. */
export interface FeedState {
  readonly url: string
  readonly answeredAt?: Date
  /** How many items it answered with that time. */
  readonly items?: number
  readonly failedAt?: Date
  /** Why it failed that time. */
  readonly reason?: string
}

/** Whether the feed's last failure, after any answer, is later than `since`. */
export function hasFailedSince(state: FeedState | undefined, since: Date): boolean {
  const failedAt = state?.failedAt
  return failedAt !== undefined && failedAt > since && !(state?.answeredAt !== undefined && state.answeredAt > failedAt)
}
