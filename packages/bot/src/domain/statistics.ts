import type { ChannelMessages } from './channel'
import type { PostState } from './post-state'
import type { RunOutcome } from './run-outcome'
import type { TimeWindow } from './time-window'

/** The counts of one period, from its start to now ([administration](../../../../docs/product/administration.md)). */
export interface PeriodCounts {
  /** News items the search runs that started in the period found. */
  readonly found: number
  /** News items listed in the posts composed in the period. */
  readonly listed: number
  /** News items the posts composed in the period left out, over the news limit. */
  readonly skipped: number
  /** Posts published in the period (a post since deleted still counts). */
  readonly published: number
  /** Posts rejected by the language check in the period. */
  readonly rejected: number
  /** Posts deleted in the period. */
  readonly deleted: number
}

/** The periods an administrator asks the counts for. */
export const StatisticsPeriod = {
  Today: 'today',
  Last7Days: 'last7Days',
  Last30Days: 'last30Days'
} as const

export type StatisticsPeriod = (typeof StatisticsPeriod)[keyof typeof StatisticsPeriod]

export type CountsByPeriod = Readonly<Record<StatisticsPeriod, PeriodCounts>>

/** A search run as the statistics show it: its time, window, counts, the post it made and its error. */
export interface RunSummary {
  readonly id: string
  readonly startedAt: Date
  readonly timeWindow: TimeWindow
  /** Whether an administrator started the run with `/run`. */
  readonly manual: boolean
  /** Absent while the run works. */
  readonly outcome?: RunOutcome | undefined
  readonly found: number
  readonly taken: number
  /** The post id of the run's post, when it made one. */
  readonly postId?: string | undefined
  readonly error?: string | undefined
}

/** The posts of one channel: those ever published to it whole, those of them deleted from it, and those it missed. */
export interface ChannelPostCounts {
  readonly channel: ChannelMessages['channel']
  readonly published: number
  readonly deleted: number
  /** Posts published to other channels that this one did not get whole. */
  readonly missed: number
}

/** A post as the statistics list it: enough to find the post id of a post to take down. */
export interface PostSummary {
  readonly id: string
  readonly composedAt: Date
  readonly itemCount: number
  readonly state: PostState
}
