/** The collections of news-bot's store. */
export const CollectionName = {
  SearchRuns: 'search_runs',
  NewsItems: 'news_items',
  Posts: 'posts',
  Settings: 'settings',
  /** The candidates of the search runs (issue I-11), never mixed with the news items that the deduplication reads. */
  Candidates: 'candidates',
  /** The outlets the runs found by the news they kept (task 8.5). */
  Outlets: 'outlets',
  /** How the feeds the source `rss` reads fared (task 8.8). */
  FeedStates: 'feed_states'
} as const

export type CollectionName = (typeof CollectionName)[keyof typeof CollectionName]
