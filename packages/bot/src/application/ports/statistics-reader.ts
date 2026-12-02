import type { ChannelPostCounts, PeriodCounts, PostSummary, RunSummary } from '../../domain/statistics'

/** The read models of the store behind the admin bot's statistics; a failure of the store is a `StoreFailed`. */
export interface StatisticsReader {
  /** The counts of everything that happened at `since` or later. */
  countsSince(since: Date): Promise<PeriodCounts>
  /** The `limit` latest runs by their start, newest first. */
  lastRuns(limit: number): Promise<readonly RunSummary[]>
  /** For each channel a published post reached, its posts published and deleted, by the channel's key order. */
  channelPosts(): Promise<readonly ChannelPostCounts[]>
  /** The `limit` latest posts by their composition, newest first. */
  recentPosts(limit: number): Promise<readonly PostSummary[]>
}
