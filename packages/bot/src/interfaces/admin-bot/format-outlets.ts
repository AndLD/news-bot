import { OutletSwitchOutcome, type OutletSwitchResult } from '../../application/outlets/outlet-switch'
import { FeedMissing, type Outlet, OutletState } from '../../domain/outlet'
import { AdminBotText } from './admin-bot-texts'

/** The answer to `/outlets`: each outlet the runs found, its state, how often it was kept, its topics and whether it has a feed. */
export function formatOutlets(outlets: readonly Outlet[]): string {
  if (outlets.length === 0) {
    return AdminBotText.NoOutlets
  }
  const lines = outlets.map((outlet) =>
    AdminBotText.OutletLine(
      outlet.domain,
      stateWord(outlet.state),
      outlet.keptRuns,
      outlet.topics.join(', '),
      feedWord(outlet)
    )
  )
  return [AdminBotText.OutletsTitle, ...lines, '', AdminBotText.OutletsUsage].join('\n')
}

/** The answer to `/outlet on|off <domain>`. */
export function formatOutletSwitch(result: OutletSwitchResult): string {
  switch (result.outcome) {
    case OutletSwitchOutcome.Unknown:
      return AdminBotText.OutletUnknown(result.domain)
    case OutletSwitchOutcome.Changed:
      return AdminBotText.OutletSwitched(result.domain, stateWord(result.state))
    case OutletSwitchOutcome.Unchanged:
      return AdminBotText.OutletAlreadySwitched(result.domain, stateWord(result.state))
  }
}

/** The notice of the outlets a run added, sent to the admin chat. */
export function formatOutletsAdded(outlets: readonly Outlet[]): string {
  return AdminBotText.OutletsAdded(outlets.length, outlets.map(({ domain }) => domain).join(', '))
}

function feedWord({ feedUrl, feedMissing }: Outlet): string {
  if (feedUrl !== undefined) {
    return AdminBotText.OutletHasFeed
  }
  return feedMissing === FeedMissing.Refused ? AdminBotText.OutletFeedRefused : AdminBotText.OutletNoFeed
}

function stateWord(state: OutletState): string {
  return state === OutletState.Active ? AdminBotText.OutletOn : AdminBotText.OutletOff
}
