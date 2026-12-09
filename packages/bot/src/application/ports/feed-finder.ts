import type { FeedSearch } from '../../domain/outlet'

/** Finds an outlet's own feed (task 8.5). */
export interface FeedFinder {
  /** The address of the outlet's RSS or Atom feed, or why none was found (I-20); never throws. */
  find(domain: string): Promise<FeedSearch>
}
