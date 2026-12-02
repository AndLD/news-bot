import type { ChannelPostCounts, CountsByPeriod, PostSummary, RunSummary } from '../../domain/statistics'
import { StatisticsPeriod } from '../../domain/statistics'
import { periodStarts } from '../../domain/statistics-periods'
import type { Clock } from '../ports/clock'
import type { StatisticsReader } from '../ports/statistics-reader'

/** How many runs and posts the lists show. */
export const LIST_LENGTH = 10

export interface QueryStatisticsOptions {
  readonly reader: StatisticsReader
  readonly clock: Clock
}

/** The statistics an administrator asks for (task 5.4), each query read fresh from the store. */
export class QueryStatistics {
  constructor(private readonly options: QueryStatisticsOptions) {}

  /** The counts for today (Kyiv time), the last 7 days and the last 30 days. */
  async counts(): Promise<CountsByPeriod> {
    const starts = periodStarts(this.options.clock.now())
    const [today, last7Days, last30Days] = await Promise.all([
      this.options.reader.countsSince(starts[StatisticsPeriod.Today]),
      this.options.reader.countsSince(starts[StatisticsPeriod.Last7Days]),
      this.options.reader.countsSince(starts[StatisticsPeriod.Last30Days])
    ])
    return {
      [StatisticsPeriod.Today]: today,
      [StatisticsPeriod.Last7Days]: last7Days,
      [StatisticsPeriod.Last30Days]: last30Days
    }
  }

  lastRuns(): Promise<readonly RunSummary[]> {
    return this.options.reader.lastRuns(LIST_LENGTH)
  }

  channelPosts(): Promise<readonly ChannelPostCounts[]> {
    return this.options.reader.channelPosts()
  }

  recentPosts(): Promise<readonly PostSummary[]> {
    return this.options.reader.recentPosts(LIST_LENGTH)
  }
}
