/** A piece of news the web search found, before the run has judged it: everything it carries comes from the search, nothing from the model. */
export interface NewsCandidate {
  readonly title: string
  readonly link: string
  /** The publisher: the host of the link. */
  readonly source: string
  /** The snippet of the item's text; it becomes the summary of the news item. */
  readonly summary: string
  readonly publishedAt: Date
}
