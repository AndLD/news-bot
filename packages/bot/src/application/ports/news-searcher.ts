import type { FoundNews } from '../../domain/news-candidate'
import type { TimeWindow } from '../../domain/time-window'

/** The search of one source of the news (task 8.1: a run asks every enabled source). */
export interface NewsSearcher {
  /**
   * The news that matches `query` and was published inside `window` (from inclusive, to exclusive), newest order not guaranteed.
   * Throws `SearchFailed` when the search cannot answer.
   */
  search(query: string, window: TimeWindow): Promise<FoundNews[]>
}
