/** What one reading of a feed's address gave: how many items it has, or why it is no feed. */
export type FeedReading = { readonly items: number } | { readonly reason: string }

/** Asks an address whether it answers with a feed (task 8.8). */
export interface FeedReader {
  /** Never throws. */
  read(url: string): Promise<FeedReading>
}
