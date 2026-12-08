import type { FeedState } from '../../domain/feed-state'

/** The store of how the feeds fared (task 8.8); a failure of the store is a `StoreFailed`. */
export interface FeedStateRepository {
  all(): Promise<readonly FeedState[]>
  /** Records that the feed at `url` answered with `items` items. */
  answered(url: string, items: number, at: Date): Promise<void>
  /** Records that the feed at `url` failed, and why; what it answered before is kept. */
  failed(url: string, reason: string, at: Date): Promise<void>
}
