import { PublishOutcome, type PostResult } from '../../../src/application/post/publish-run-post'
import type { RunResult } from '../../../src/application/search/search-runner'
import { PostState } from '../../../src/domain/post-state'
import { RunTrigger } from '../../../src/domain/run-trigger'
import type { FinishedSearchRun } from '../../../src/domain/search-run'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../../src/domain/search-run'
import { createTimeWindow } from '../../../src/domain/time-window'

const startedAt = new Date('2026-12-03T05:00:00Z')
const finishedAt = new Date('2026-12-03T05:02:00Z')
const window = createTimeWindow(new Date('2026-12-02T14:00:00Z'), startedAt)

/** A run that succeeded with these counts. */
export function aSucceededRun(
  found: number,
  taken: number,
  trigger: RunTrigger = RunTrigger.Manual
): FinishedSearchRun {
  return succeedSearchRun(startSearchRun('run-1', window, startedAt, trigger), { found, taken }, finishedAt)
}

/** A run that failed with this error. */
export function aFailedRun(error: string): FinishedSearchRun {
  return failSearchRun(
    startSearchRun('run-1', window, startedAt, RunTrigger.Manual),
    error,
    { found: 0, taken: 0 },
    finishedAt
  )
}

const fields = {
  id: 'POST01',
  runId: 'run-1',
  listedItemIds: ['n1', 'n2'],
  skippedItemIds: ['n3'],
  composedAt: finishedAt
}

/** The post results of each outcome. */
export const PostResultOf = {
  noPost: (): PostResult => ({ outcome: PublishOutcome.NoPost }),
  published: (): PostResult => ({
    outcome: PublishOutcome.Published,
    post: { ...fields, state: PostState.Published, publishedAt: finishedAt, messages: [] },
    failed: []
  }),
  rejected: (reason: string): PostResult => ({
    outcome: PublishOutcome.Rejected,
    post: { ...fields, state: PostState.Rejected, rejectedAt: finishedAt, rejectionReason: reason }
  }),
  notDelivered: (): PostResult => ({
    outcome: PublishOutcome.NotDelivered,
    post: { ...fields, state: PostState.Composed },
    failed: []
  })
} as const

/** A run result. */
export function aRunResult(run: FinishedSearchRun, post: PostResult = PostResultOf.noPost()): RunResult {
  return { run, post }
}
