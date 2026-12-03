/** The collections of news-bot's store. */
export const CollectionName = {
  SearchRuns: 'search_runs',
  NewsItems: 'news_items',
  Posts: 'posts',
  Settings: 'settings'
} as const

export type CollectionName = (typeof CollectionName)[keyof typeof CollectionName]
