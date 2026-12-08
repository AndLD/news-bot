import {
  type FeedChange,
  FeedChangeOutcome,
  type FeedList,
  type ListedFeed
} from '../../application/outlets/manage-feeds'
import type { FeedSearchPass } from '../../application/outlets/find-feeds'
import { hasFailedSince } from '../../domain/feed-state'
import { FeedMissing } from '../../domain/outlet'
import { AdminBotText } from './admin-bot-texts'
import { formatMoment } from './format-statistics'

/** The most characters of the reason a feed failed that the answer shows. */
const REASON_LENGTH = 100

/** The answer to `/feeds`: every feed the source `rss` reads and how it fared, then the outlets with no feed and why. */
export function formatFeeds({ feeds, missing }: FeedList): string {
  const blocks = [
    [feeds.length === 0 ? AdminBotText.NoFeeds : AdminBotText.FeedsTitle, ...feeds.map(feedLine)].join('\n')
  ]
  if (missing.length > 0) {
    const lines = missing.map(({ domain, reason }) => `${domain} — ${reasonWord(reason)}`)
    blocks.push([AdminBotText.FeedsMissingTitle, ...lines].join('\n'))
  }
  return [...blocks, AdminBotText.FeedsUsage].join('\n\n')
}

/** The answer to `/feeds add` and `/feeds remove`. */
export function formatFeedChange(change: FeedChange): string {
  switch (change.outcome) {
    case FeedChangeOutcome.Invalid:
      return AdminBotText.FeedsUsage
    case FeedChangeOutcome.Refused:
      return AdminBotText.FeedRefused(change.domain)
    case FeedChangeOutcome.InFile:
      return AdminBotText.FeedInFile(change.domain)
    case FeedChangeOutcome.NotAFeed:
      return AdminBotText.FeedNotAFeed(change.reason.slice(0, REASON_LENGTH))
    case FeedChangeOutcome.Added:
      return change.off
        ? AdminBotText.FeedAddedOff(change.domain, change.items)
        : AdminBotText.FeedAdded(change.domain, change.items)
    case FeedChangeOutcome.Removed:
      return AdminBotText.FeedRemoved(change.domain)
    case FeedChangeOutcome.Unknown:
      return AdminBotText.FeedUnknown(change.domain)
  }
}

/** The answer when the search `/feeds find` started ends; none when another search was working. */
export function formatFeedSearch(pass: FeedSearchPass | undefined): string {
  if (pass === undefined) {
    return AdminBotText.FeedSearchBusy
  }
  return AdminBotText.FeedSearchDone(pass.searched, pass.found.join(', '))
}

function feedLine({ domain, url, origin, state }: ListedFeed): string {
  return `${domain} — ${AdminBotText.FeedOrigins[origin]}; ${fared(state)}\n  ${url}`
}

function fared(state: ListedFeed['state']): string {
  if (state?.failedAt !== undefined && hasFailedSince(state, new Date(0))) {
    return AdminBotText.FeedFailed(formatMoment(state.failedAt), (state.reason ?? '').slice(0, REASON_LENGTH))
  }
  return state?.answeredAt === undefined
    ? AdminBotText.FeedNotRead
    : AdminBotText.FeedAnswered(formatMoment(state.answeredAt), state.items ?? 0)
}

function reasonWord(reason: FeedMissing | undefined): string {
  return reason === undefined ? AdminBotText.FeedNotSearched : AdminBotText.FeedMissingReasons[reason]
}
