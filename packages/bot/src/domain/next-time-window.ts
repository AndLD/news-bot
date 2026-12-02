import { DomainRuleViolation } from './domain-rule-violation'
import type { SucceededSearchRun } from './search-run'
import type { TimeWindow } from './time-window'
import { createTimeWindow } from './time-window'

const HOUR_MS = 60 * 60 * 1000

/**
 * The time window of a run that starts at `startedAt`: from the end of the last successful run's window up to the start, never longer
 * than the look-back limit. The first run, and a run after a gap longer than the limit, look back over the whole limit. A failed run is
 * never the last successful one, so the span it missed stays in the next window. A last window that ends after the start (the clock
 * went back) gives an empty window, so no news is taken twice.
 */
export function nextTimeWindow(
  lastSuccessfulRun: SucceededSearchRun | undefined,
  startedAt: Date,
  lookBackLimitHours: number
): TimeWindow {
  if (!Number.isFinite(lookBackLimitHours) || lookBackLimitHours <= 0) {
    throw new DomainRuleViolation(
      `the look-back limit must be a positive number of hours, not ${String(lookBackLimitHours)}`
    )
  }
  const end = startedAt.getTime()
  const earliest = end - lookBackLimitHours * HOUR_MS
  const lastEnd = lastSuccessfulRun?.timeWindow.to.getTime() ?? earliest
  return createTimeWindow(new Date(Math.min(Math.max(lastEnd, earliest), end)), startedAt)
}
