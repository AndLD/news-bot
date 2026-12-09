import type { NewsItem } from '../../domain/news-item'

/** The store of the news items; a failure of the store is a `StoreFailed`. */
export interface NewsItemRepository {
  /** Stores the items whose normalized link no stored item has, the first of a batch included; returns the ones stored, in order. */
  addNew(items: readonly NewsItem[]): Promise<readonly NewsItem[]>
  /** The links among `normalizedLinks` (each the form `normalizeLink` gives) that a stored item has. */
  storedLinks(normalizedLinks: readonly string[]): Promise<ReadonlySet<string>>
  /** Saves the states of stored items (listed or skipped by their post). */
  saveStates(items: readonly NewsItem[]): Promise<void>
  /** The items a run took, in the order they were stored. */
  ofRun(runId: string): Promise<readonly NewsItem[]>
  /** The items published at `since` or later, oldest first: the recent stories that deduplication compares a new item against. */
  publishedSince(since: Date): Promise<readonly NewsItem[]>
}
