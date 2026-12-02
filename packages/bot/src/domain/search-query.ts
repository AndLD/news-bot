/** The scope every query starts with: the news is about Ukraine. */
export const SEARCH_QUERY_PREFIX = 'Україна: '

/** The longest query the news search takes, in characters. */
export const MAX_SEARCH_QUERY_LENGTH = 400

/** The most placements, so the most searches, one search run may make: the free tier of the news search is spent on no more (record 0001). */
export const MAX_PLACEMENTS_PER_RUN = 12

/** The query of a placement: the scope, then its words joined by commas, cut at a whole word so that it fits the limit. */
export function searchQueryOf(words: readonly string[]): string {
  const full = `${SEARCH_QUERY_PREFIX}${words.join(', ')}`
  if (full.length <= MAX_SEARCH_QUERY_LENGTH) {
    return full
  }
  const head = full.slice(0, MAX_SEARCH_QUERY_LENGTH)
  const endsAtWord = /[\s,]/.test(full.charAt(MAX_SEARCH_QUERY_LENGTH))
  const whole = endsAtWord ? head : head.slice(0, Math.max(head.lastIndexOf(' '), 0))
  return whole.replace(/[\s,]+$/, '')
}
