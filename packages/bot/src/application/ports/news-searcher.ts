import type { NewsCandidate } from '../../domain/news-candidate'
import type { TimeWindow } from '../../domain/time-window'

/** The web search for news. */
export interface NewsSearcher {
  /**
   * The news that matches `query` and was published inside `window` (from inclusive, to exclusive), newest order not guaranteed.
   * Throws `SearchFailed` when the search cannot answer.
   */
  search(query: string, window: TimeWindow): Promise<NewsCandidate[]>
}
