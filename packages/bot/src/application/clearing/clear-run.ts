import type { OutletSettings } from '../../domain/news-source'
import { outletsWithoutRun, type OutletsOfRun, type OutletsWithoutRun } from '../../domain/outlet'
import type { Post } from '../../domain/post'
import { PostState } from '../../domain/post-state'
import type { SearchRun } from '../../domain/search-run'
import { StoreFailed } from '../errors/store-failed'
import type { Clock } from '../ports/clock'
import type { MessageDeleter } from '../ports/message-deleter'
import type { ErasedRun, RunDataRepository, RunIdPlace } from '../ports/run-data-repository'
import type { SearchRunRepository } from '../ports/search-run-repository'
import { deleteMessages, type MessageFailure, messagesOf } from '../post/delete-messages'

/** How long a run shown to an administrator can be confirmed by them. */
export const CONFIRMATION_MS = 10 * 60_000

/** What became of a request to clear a run. */
export const ClearOutcome = {
  /** The store holds neither the run nor anything with its id. */
  NotFound: 'not-found',
  /** Nothing was changed: the run is shown, and the same administrator can confirm it. */
  Shown: 'shown',
  /** A message of the run's post could not be deleted, so the store was not touched. */
  MessagesLeft: 'messages-left',
  /** The run and everything it left is deleted. */
  Cleared: 'cleared'
} as const
export type ClearOutcome = (typeof ClearOutcome)[keyof typeof ClearOutcome]

/** What a run left, as an administrator is shown it before it is deleted. */
export interface RunToClear {
  readonly runId: string
  /** Absent when the run itself is not stored and only documents with its id are. */
  readonly run?: SearchRun
  /** Whether no run started after it. */
  readonly isNewest: boolean
  readonly posts: readonly Post[]
  readonly newsItems: number
  readonly candidates: number
  readonly outlets: OutletsWithoutRun
}

export type ShowResult =
  | { readonly outcome: typeof ClearOutcome.NotFound; readonly runId: string }
  | { readonly outcome: typeof ClearOutcome.Shown; readonly shown: RunToClear }

export type ClearResult =
  | ShowResult
  | {
      readonly outcome: typeof ClearOutcome.MessagesLeft
      readonly runId: string
      readonly failures: readonly MessageFailure[]
    }
  | {
      readonly outcome: typeof ClearOutcome.Cleared
      readonly runId: string
      readonly wasNewest: boolean
      /** The messages taken off the channels, those already gone included. */
      readonly messages: number
      readonly erased: ErasedRun
      /** What still has the run's id; undefined when the store could not be asked. */
      readonly left: readonly RunIdPlace[] | undefined
    }

/** The part of the logger the use case writes to. */
export interface ClearLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface ClearRunDependencies {
  readonly runs: Pick<SearchRunRepository, 'findById' | 'latest'>
  readonly data: RunDataRepository
  readonly deleter: MessageDeleter
  readonly clock: Clock
  readonly log: ClearLog
  /** The rules by which a run adds outlets: one the other runs alone would have added stays. */
  readonly outletSettings: Pick<OutletSettings, 'minKeptRuns' | 'maxAdded' | 'neverAdd'>
  readonly blocked: readonly string[]
}

/** A run shown to an administrator: when, and what of it they agree to by confirming. */
interface Confirmation {
  readonly until: number
  readonly agreed: string
}

/**
 * Clears a search run with everything it left (task 6.17, [administration](../../../../../docs/product/administration.md#clearing-a-run)).
 * `show` changes nothing. `clear` does it only for a run the same administrator was shown in the last 10 minutes, and shows it again otherwise,
 * also when it has got a newer run or another state of its post since. First the messages of its posts are deleted from every channel; while
 * one is left, the store is not touched. Then the store deletes everything with the run's id in one transaction, and is asked whether anything
 * is left. After a failure anywhere the same command can be sent again: a message already gone counts as deleted, the transaction does all or
 * nothing, and a run already cleared is answered as one nothing is left of. A failure of the store before the end of the transaction is a
 * `StoreFailed`, left to the caller. No run, resend or deletion may work at the same time: `SearchRunner` calls `clear`.
 */
export class ClearRun {
  private readonly confirmations = new Map<string, Confirmation>()

  constructor(private readonly deps: ClearRunDependencies) {}

  async show(administratorId: number, runId: string): Promise<ShowResult> {
    const run = await this.read(runId)
    return run === undefined ? { outcome: ClearOutcome.NotFound, runId } : this.shownTo(administratorId, run)
  }

  async clear(administratorId: number, runId: string): Promise<ClearResult> {
    const { data, log } = this.deps
    const run = await this.read(runId)
    if (run === undefined) {
      return { outcome: ClearOutcome.NotFound, runId }
    }
    if (!this.isConfirmed(administratorId, run)) {
      return this.shownTo(administratorId, run)
    }
    const { messages, failures } = await this.deleteMessagesOf(run.posts)
    if (failures.length > 0) {
      log.warn(
        { administratorId, runId, failures },
        'a search run was not cleared: a message of its post could not be deleted'
      )
      return { outcome: ClearOutcome.MessagesLeft, runId, failures }
    }
    const erased = await data.erase(runId, (outlets) => this.withoutRun(runId, outlets))
    this.confirmations.delete(keyOf(administratorId, runId))
    const left = await this.leftOf(runId)
    log.info(
      {
        administratorId,
        runId,
        messages,
        posts: erased.posts,
        newsItems: erased.newsItems,
        candidates: erased.candidates,
        outlets: erased.outlets.removed,
        left
      },
      'a search run was cleared'
    )
    return { outcome: ClearOutcome.Cleared, runId, wasNewest: run.isNewest, messages, erased, left }
  }

  private async read(runId: string): Promise<RunToClear | undefined> {
    const { runs, data } = this.deps
    const run = await runs.findById(runId)
    if (run === undefined && (await data.placesOf(runId)).length === 0) {
      return undefined
    }
    const isNewest = (await runs.latest())?.id === runId
    const { posts, newsItems, candidates, outlets } = await data.read(runId)
    return {
      runId,
      ...(run !== undefined && { run }),
      isNewest,
      posts,
      newsItems,
      candidates,
      outlets: this.withoutRun(runId, outlets)
    }
  }

  private withoutRun(runId: string, outlets: OutletsOfRun): OutletsWithoutRun {
    return outletsWithoutRun(runId, outlets, this.deps.blocked, this.deps.outletSettings)
  }

  private shownTo(administratorId: number, shown: RunToClear): ShowResult {
    const now = this.deps.clock.now().getTime()
    for (const [key, { until }] of this.confirmations) {
      if (until < now) {
        this.confirmations.delete(key)
      }
    }
    this.confirmations.set(keyOf(administratorId, shown.runId), {
      until: now + CONFIRMATION_MS,
      agreed: agreedOf(shown)
    })
    return { outcome: ClearOutcome.Shown, shown }
  }

  private isConfirmed(administratorId: number, run: RunToClear): boolean {
    const confirmation = this.confirmations.get(keyOf(administratorId, run.runId))
    return (
      confirmation !== undefined &&
      this.deps.clock.now().getTime() <= confirmation.until &&
      confirmation.agreed === agreedOf(run)
    )
  }

  private async deleteMessagesOf(posts: readonly Post[]): Promise<{ messages: number; failures: MessageFailure[] }> {
    let messages = 0
    const failures: MessageFailure[] = []
    for (const post of posts) {
      if (post.state === PostState.Published) {
        messages += messagesOf(post).reduce((total, { messageIds }) => total + messageIds.length, 0)
        failures.push(...(await deleteMessages(post, this.deps.deleter)))
      }
    }
    return { messages, failures }
  }

  /** What is left of a run that is cleared; a store that cannot be asked does not undo that, so it is logged. */
  private async leftOf(runId: string): Promise<readonly RunIdPlace[] | undefined> {
    try {
      return await this.deps.data.placesOf(runId)
    } catch (error) {
      if (!(error instanceof StoreFailed)) {
        throw error
      }
      this.deps.log.warn({ err: error, runId }, 'the store could not be asked what is left of a cleared search run')
      return undefined
    }
  }
}

function keyOf(administratorId: number, runId: string): string {
  return `${String(administratorId)}:${runId}`
}

/** What changes the meaning of a confirmation: whether the run is the newest, and the state of each of its posts. */
function agreedOf({ isNewest, posts }: RunToClear): string {
  return JSON.stringify([isNewest, posts.map(({ id, state }) => [id, state])])
}
