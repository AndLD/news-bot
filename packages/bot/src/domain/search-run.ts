import { DomainRuleViolation } from './domain-rule-violation'
import { type FilledFixedItem, type FixedItemFailure, type FixedItemsOfRun, NO_FIXED_ITEMS } from './fixed-item'
import type { SourceFailure } from './news-source'
import { RunOutcome } from './run-outcome'
import type { RunTrigger } from './run-trigger'
import type { TimeWindow } from './time-window'

/** How many news items a run found, and how many of them it took. */
export interface RunCounts {
  readonly found: number
  readonly taken: number
}

/** The fixed items a run filled for its post and the ones it left out (task 8.6); each list is absent when empty. */
export interface RunFixedItems {
  readonly fixedItems?: readonly FilledFixedItem[]
  readonly failedFixedItems?: readonly FixedItemFailure[]
}

/** One search for news inside one time window, started and not yet finished. */
export interface StartedSearchRun {
  readonly id: string
  readonly startedAt: Date
  readonly timeWindow: TimeWindow
  /** A run of the schedule, or a manual one; both look at the same window. */
  readonly trigger: RunTrigger
  readonly outcome?: undefined
}

/** A run that took its news items; its window is where the next run starts. */
export interface SucceededSearchRun extends Omit<StartedSearchRun, 'outcome'>, RunFixedItems {
  readonly outcome: typeof RunOutcome.Succeeded
  readonly finishedAt: Date
  readonly counts: RunCounts
  /** The sources that failed while the others answered (task 8.1); absent when none did. */
  readonly failedSources?: readonly SourceFailure[]
}

/** A run that failed; its window stays uncovered, so the next run looks at it again. */
export interface FailedSearchRun extends Omit<StartedSearchRun, 'outcome'>, RunFixedItems {
  readonly outcome: typeof RunOutcome.Failed
  readonly finishedAt: Date
  readonly counts: RunCounts
  readonly error: string
  /** The sources that failed (task 8.1); absent when none did. */
  readonly failedSources?: readonly SourceFailure[]
}

export type FinishedSearchRun = SucceededSearchRun | FailedSearchRun
export type SearchRun = StartedSearchRun | FinishedSearchRun

/** A run that starts at `startedAt` and looks at a window that ends no later than its start. */
export function startSearchRun(
  id: string,
  timeWindow: TimeWindow,
  startedAt: Date,
  trigger: RunTrigger
): StartedSearchRun {
  if (id.trim() === '') {
    throw new DomainRuleViolation('a search run needs an id')
  }
  if (timeWindow.to.getTime() > startedAt.getTime()) {
    throw new DomainRuleViolation(`the search run ${id} looks at news after its own start`)
  }
  return { id, startedAt, timeWindow, trigger }
}

/** The run once it took its news items, with the sources that failed meanwhile and its fixed items. */
export function succeedSearchRun(
  run: SearchRun,
  counts: RunCounts,
  at: Date,
  failedSources: readonly SourceFailure[] = [],
  fixed: FixedItemsOfRun = NO_FIXED_ITEMS
): SucceededSearchRun {
  const started = expectStarted(run, at)
  return {
    ...started,
    outcome: RunOutcome.Succeeded,
    finishedAt: at,
    counts: checkCounts(run.id, counts),
    ...failuresOf(failedSources),
    ...fixedItemsOf(fixed)
  }
}

/** The run once it failed, with what failed, the sources that failed and its fixed items. */
export function failSearchRun(
  run: SearchRun,
  error: string,
  counts: RunCounts,
  at: Date,
  failedSources: readonly SourceFailure[] = [],
  fixed: FixedItemsOfRun = NO_FIXED_ITEMS
): FailedSearchRun {
  const started = expectStarted(run, at)
  if (error.trim() === '') {
    throw new DomainRuleViolation(`the failure of the search run ${run.id} needs an error`)
  }
  return {
    ...started,
    outcome: RunOutcome.Failed,
    finishedAt: at,
    counts: checkCounts(run.id, counts),
    error,
    ...failuresOf(failedSources),
    ...fixedItemsOf(fixed)
  }
}

function failuresOf(failedSources: readonly SourceFailure[]): { readonly failedSources?: readonly SourceFailure[] } {
  return failedSources.length === 0 ? {} : { failedSources: [...failedSources] }
}

function fixedItemsOf(fixed: FixedItemsOfRun): RunFixedItems {
  return {
    ...(fixed.filled.length === 0 ? {} : { fixedItems: [...fixed.filled] }),
    ...(fixed.failed.length === 0 ? {} : { failedFixedItems: [...fixed.failed] })
  }
}

function expectStarted(run: SearchRun, at: Date): Omit<StartedSearchRun, 'outcome'> {
  if (run.outcome !== undefined) {
    throw new DomainRuleViolation(`the search run ${run.id} has already ${run.outcome}`)
  }
  if (at.getTime() < run.startedAt.getTime()) {
    throw new DomainRuleViolation(`the search run ${run.id} cannot finish before it started`)
  }
  return { id: run.id, startedAt: run.startedAt, timeWindow: run.timeWindow, trigger: run.trigger }
}

function checkCounts(runId: string, counts: RunCounts): RunCounts {
  const whole = (value: number): boolean => Number.isInteger(value) && value >= 0
  if (!whole(counts.found) || !whole(counts.taken) || counts.taken > counts.found) {
    throw new DomainRuleViolation(
      `the search run ${runId} has counts found ${String(counts.found)} and taken ${String(counts.taken)}, which no run can have`
    )
  }
  return counts
}
