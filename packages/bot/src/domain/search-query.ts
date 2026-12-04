import type { IncludedTopic } from './search-criteria'

/** The longest query the news search takes, in characters (Tavily's limit). */
export const MAX_SEARCH_QUERY_LENGTH = 400

/** One search of a run: a short query of the owner's and the placement whose search it is (issue I-9). */
export interface SearchQuery {
  readonly placement: IncludedTopic
  readonly query: string
}

/** The searches of a run: every query of every placement, in the order of the criteria; each one is one search of each source. */
export function searchQueriesOf(include: readonly IncludedTopic[]): SearchQuery[] {
  return include.flatMap((placement) => placement.queries.map((query) => ({ placement, query })))
}
