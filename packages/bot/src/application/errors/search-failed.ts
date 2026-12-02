/** The web search could not answer: the use case records it on the search run, and the cause says why. */
export class SearchFailed extends Error {
  constructor(reason: string, cause?: unknown) {
    super(`the news search failed: ${reason}`, { cause })
    this.name = 'SearchFailed'
  }
}
