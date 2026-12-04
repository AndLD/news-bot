/** Finds an outlet's own feed (task 8.5). */
export interface FeedFinder {
  /** The address of the outlet's RSS or Atom feed, or none when none is found; never throws. */
  find(domain: string): Promise<string | undefined>
}
