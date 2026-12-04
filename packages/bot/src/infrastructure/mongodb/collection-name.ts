/** The collections of news-bot's store. */
export const CollectionName = {
  SearchRuns: 'search_runs',
  NewsItems: 'news_items',
  Posts: 'posts',
  Settings: 'settings',
  /** The candidates of the search runs (issue I-11), never mixed with the news items that the deduplication reads. */
  Candidates: 'candidates'
} as const

export type CollectionName = (typeof CollectionName)[keyof typeof CollectionName]
