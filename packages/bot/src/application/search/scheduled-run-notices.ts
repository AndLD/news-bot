import { isFailureTold } from '../../domain/failure-notice-rule'
import { RunOutcome } from '../../domain/run-outcome'
import type { FinishedSearchRun } from '../../domain/search-run'
import { PublishOutcome, type PostResult } from '../post/publish-run-post'
import type { Clock } from '../ports/clock'
import type { RunNotice } from '../ports/run-notice'
import type { SearchRunRepository } from '../ports/search-run-repository'

/** The part of the logger the notices write to. */
export interface RunNoticesLog {
  warn(fields: object, message: string): void
}

export interface ScheduledRunNoticesDependencies {
  readonly runs: Pick<SearchRunRepository, 'failedScheduledInARow'>
  readonly notice: RunNotice
  readonly clock: Clock
  readonly log: RunNoticesLog
}

/**
 * What the admin chat is told of the scheduled search runs (task 6.16): a failed run (of those failing one after another, the first, the
 * third and every sixth), the first run that succeeds after them, a rejected post, a post no channel took, and a post a channel got only part of
 * (I-33). The count of the failed runs
 * comes from the stored runs, so a restart does not forget it. A manual run is not told here: `/run` answers with what it came to. Nothing
 * here throws: a notice that cannot be sent is logged.
 */
export class ScheduledRunNotices {
  constructor(private readonly deps: ScheduledRunNoticesDependencies) {}

  /** Tells what a finished scheduled run and its post came to, if there is something to tell. */
  async finished(run: FinishedSearchRun, post: PostResult): Promise<void> {
    const { runs, notice } = this.deps
    if (run.outcome === RunOutcome.Failed) {
      await this.tell({ runId: run.id }, async () => {
        const inARow = (await runs.failedScheduledInARow(run.startedAt)) + 1
        if (isFailureTold(inARow)) {
          await notice.runFailed(run.startedAt, run.error, inARow)
        }
      })
      return
    }
    await this.tell({ runId: run.id }, async () => {
      const failed = await runs.failedScheduledInARow(run.startedAt)
      if (failed > 0) {
        await notice.runsRecovered(run.startedAt, failed)
      }
    })
    if (post.outcome === PublishOutcome.Rejected) {
      await this.tell({ runId: run.id, postId: post.post.id }, () =>
        notice.postRejected(run.startedAt, post.post.id, post.post.rejectionReason)
      )
    }
    if (post.outcome === PublishOutcome.Published && post.failed.length > 0) {
      await this.tell({ runId: run.id, postId: post.post.id }, () =>
        notice.postPartlyDelivered(run.startedAt, post.post)
      )
    }
    if (post.outcome === PublishOutcome.NotDelivered) {
      await this.tell({ runId: run.id, postId: post.post.id }, () =>
        notice.postNotDelivered(run.startedAt, post.post.id)
      )
    }
  }

  /** Tells of a scheduled run that broke off with an error instead of ending: the store could not record the run or its post. */
  async interrupted(error: unknown): Promise<void> {
    const reason = error instanceof Error ? error.message : String(error)
    await this.tell({}, () => this.deps.notice.runInterrupted(this.deps.clock.now(), reason))
  }

  private async tell(fields: object, send: () => Promise<void>): Promise<void> {
    try {
      await send()
    } catch (error) {
      // The message only: the Telegram library's network error holds the request's address, and with it the bot's token
      const reason = error instanceof Error ? error.message : String(error)
      this.deps.log.warn({ ...fields, reason }, 'the notice of a scheduled run could not be sent')
    }
  }
}
