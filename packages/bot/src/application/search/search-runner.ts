import { RunOutcome } from '../../domain/run-outcome'
import { RunTrigger } from '../../domain/run-trigger'
import type { FinishedSearchRun } from '../../domain/search-run'
import type { ClearResult, ClearRun } from '../clearing/clear-run'
import { PublishOutcome, type PostResult, type PublishRunPost } from '../post/publish-run-post'
import { ResendOutcome, type ResendPost, type ResendResult } from '../post/resend-post'
import type { SendPostRest } from '../post/send-post-rest'
import type { RunSearch } from './run-search'

/** A finished run and what became of its post; a failed run has no post. */
export interface RunResult {
  readonly run: FinishedSearchRun
  readonly post: PostResult
}

/** The part of the logger the runner writes to. */
export interface RunnerLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
  error(fields: object, message: string): void
}

/** What tells of the scheduled runs (task 6.16); it never throws. */
export interface ScheduledRunReport {
  finished(run: FinishedSearchRun, post: PostResult): Promise<void>
  interrupted(error: unknown): Promise<void>
}

export interface SearchRunnerDependencies {
  readonly runSearch: Pick<RunSearch, 'run'>
  readonly publishRunPost: Pick<PublishRunPost, 'publish'>
  readonly resendPost: Pick<ResendPost, 'resend'>
  readonly clearRun: Pick<ClearRun, 'clear'>
  readonly scheduledRuns: ScheduledRunReport
  readonly log: RunnerLog
  /** Sends the rest of a post a channel got only part of, later in the run's work (I-33); without it, the post stays as it went out. */
  readonly sendPostRest?: Pick<SendPostRest, 'later'>
}

/**
 * A search run with its post, one at a time (task 6.5): the schedule and an administrator's `/run` start runs here, and a start while a run is
 * working starts nothing. An administrator's resend of a post that reached no channel (task 6.12) works here too, so that it never meets a
 * run that is publishing: a resend while a run or another resend works starts nothing, and so does a run while a resend works. The clearing of a
 * run (task 6.17) works alone: it starts nothing while a run, a resend or a deletion of posts works, and none of them starts while it works; a
 * deletion otherwise goes on beside a run, as before. A failed run
 * is logged, and so is what became of the post: an error for a post no channel took, a warning for a rejected one. What a scheduled run
 * came to is also told to the administrators (task 6.16); a manual run is answered by `/run`. A post that a channel got only part of is
 * completed later in the same work, before it is told (I-33).
 */
export class SearchRunner {
  private working: Promise<unknown> | undefined
  private clearing = false
  private deletions = 0

  constructor(private readonly deps: SearchRunnerDependencies) {}

  /** Starts a run, or returns undefined when a run, a resend or a clearing is already working. The promise rejects when the store cannot record the run or its post. */
  start(trigger: RunTrigger): Promise<RunResult> | undefined {
    return this.exclusive(() => this.runOnce(trigger))
  }

  /** Sends a post again, or returns undefined when a run, a resend or a clearing is already working. The promise rejects when the store fails. */
  resend(postId: string): Promise<ResendResult> | undefined {
    return this.exclusive(async () => {
      const result = await this.deps.resendPost.resend(postId)
      if ('post' in result && result.outcome !== ResendOutcome.RestSent) {
        logPost(this.deps.log, result.post.runId, result)
      }
      return result
    })
  }

  /**
   * Clears a run for the administrator, or returns undefined when a run, a resend, a deletion or another clearing is already working. The
   * promise rejects when the store fails.
   */
  clear(administratorId: number, runId: string): Promise<ClearResult> | undefined {
    if (this.deletions > 0) {
      return undefined
    }
    return this.exclusive(async () => {
      this.clearing = true
      try {
        return await this.deps.clearRun.clear(administratorId, runId)
      } finally {
        this.clearing = false
      }
    })
  }

  /** Does `deletion`, which deletes posts from the channels, or returns undefined when a run is being cleared. */
  deletePosts<T>(deletion: () => Promise<T>): Promise<T> | undefined {
    if (this.clearing) {
      return undefined
    }
    this.deletions += 1
    return deletion().finally(() => {
      this.deletions -= 1
    })
  }

  /** Waits for the run, the resend or the clearing that is working, if any, whatever its end. */
  async idle(): Promise<void> {
    await this.working?.catch(() => undefined)
  }

  private exclusive<T>(work: () => Promise<T>): Promise<T> | undefined {
    if (this.working !== undefined) {
      return undefined
    }
    const working = work()
    this.working = working
    const release = (): void => {
      this.working = undefined
    }
    working.then(release, release)
    return working
  }

  private async runOnce(trigger: RunTrigger): Promise<RunResult> {
    if (trigger !== RunTrigger.Scheduled) {
      return this.searchAndPublish(trigger)
    }
    let result: RunResult
    try {
      result = await this.searchAndPublish(trigger)
    } catch (error) {
      await this.deps.scheduledRuns.interrupted(error)
      throw error
    }
    await this.deps.scheduledRuns.finished(result.run, result.post)
    return result
  }

  private async searchAndPublish(trigger: RunTrigger): Promise<RunResult> {
    const { runSearch, publishRunPost, log } = this.deps
    const run = await runSearch.run(trigger)
    if (run.outcome === RunOutcome.Failed) {
      log.error({ runId: run.id, trigger, error: run.error }, 'a search run failed')
      return { run, post: { outcome: PublishOutcome.NoPost } }
    }
    if (run.counts.taken === 0) {
      return { run, post: { outcome: PublishOutcome.NoPost } }
    }
    const published = await publishRunPost.publish(run.id, run.fixedItems)
    logPost(log, run.id, published)
    return { run, post: await this.completed(published) }
  }

  /** The post once the rest of it went out later to the channels that got only part of it (I-33), if any did. */
  private async completed(post: PostResult): Promise<PostResult> {
    const { sendPostRest } = this.deps
    if (sendPostRest === undefined || post.outcome !== PublishOutcome.Published || post.failed.length === 0) {
      return post
    }
    const sent = await sendPostRest.later(post.post)
    return { ...post, post: sent, failed: sent.missed ?? [] }
  }
}

function logPost(log: RunnerLog, runId: string, result: PostResult): void {
  if (result.outcome !== PublishOutcome.NoPost && result.writingProblem !== undefined) {
    log.warn(
      { runId, postId: result.post.id, reason: result.writingProblem },
      "a post goes without the language model's emoji, highlights and summary"
    )
  }
  if (result.outcome !== PublishOutcome.NoPost && result.generatedTextProblem !== undefined) {
    log.warn(
      { runId, postId: result.post.id, reason: result.generatedTextProblem },
      'the footer of a post shows the fallback instead of a generated text'
    )
  }
  switch (result.outcome) {
    case PublishOutcome.NoPost:
      break
    case PublishOutcome.Published:
      log.info({ runId, postId: result.post.id, failedChannels: result.failed.length }, 'a post was published')
      break
    case PublishOutcome.Rejected:
      log.warn({ runId, postId: result.post.id, reason: result.post.rejectionReason }, 'a post was rejected')
      break
    case PublishOutcome.NotDelivered:
      log.error({ runId, postId: result.post.id, failed: result.failed }, 'a post reached no channel')
      break
  }
}
