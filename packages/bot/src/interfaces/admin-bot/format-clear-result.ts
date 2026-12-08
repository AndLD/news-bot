import { ClearOutcome, type ClearResult, type RunToClear } from '../../application/clearing/clear-run'
import { messagesOf } from '../../application/post/delete-messages'
import type { Post } from '../../domain/post'
import { PostState } from '../../domain/post-state'
import type { SearchRun } from '../../domain/search-run'
import { RunOutcome } from '../../domain/run-outcome'
import { RunTrigger } from '../../domain/run-trigger'
import { AdminBotText, StateLabel } from './admin-bot-texts'
import { formatMoment } from './format-statistics'

type ClearedRun = Extract<ClearResult, { outcome: typeof ClearOutcome.Cleared }>

/** The answer to `/clear <run id>` and `/clear <run id> confirm` (task 6.17). */
export function formatClearResult(result: ClearResult): string {
  switch (result.outcome) {
    case ClearOutcome.NotFound:
      return AdminBotText.ClearNotFound(result.runId)
    case ClearOutcome.Shown:
      return shownRun(result.shown)
    case ClearOutcome.MessagesLeft: {
      const channels = [...new Set(result.failures.map(({ channel }) => channel.address))]
      return AdminBotText.ClearMessagesLeft(result.runId, result.failures.length, channels.join(', '))
    }
    case ClearOutcome.Cleared:
      return clearedRun(result)
  }
}

/** What the run left, the limits of clearing one that is not the newest, and how to confirm. */
function shownRun({ runId, run, isNewest, posts, candidates, newsItems, outlets }: RunToClear): string {
  const { removed, staying } = outlets
  return [
    [
      AdminBotText.ClearTitle(runId),
      run === undefined ? AdminBotText.ClearRunNotStored : runLine(run),
      ...(posts.length === 0 ? [AdminBotText.ClearNoPost] : posts.map(postLine)),
      AdminBotText.ClearCounts(candidates, newsItems),
      ...(removed.length === 0 ? [] : [AdminBotText.ClearOutletsGo(removed.join(', '))]),
      ...(staying.length === 0 ? [] : [AdminBotText.ClearOutletsStay(staying.join(', '))]),
      ...(removed.length + staying.length === 0 ? [AdminBotText.ClearNoOutlets] : [])
    ].join('\n'),
    ...(isNewest ? [] : [AdminBotText.ClearNotNewest]),
    AdminBotText.ClearConfirm(runId)
  ].join('\n\n')
}

function runLine({ startedAt, outcome, trigger }: SearchRun): string {
  const state =
    outcome === RunOutcome.Succeeded
      ? StateLabel.succeeded
      : outcome === RunOutcome.Failed
        ? StateLabel.failed
        : StateLabel.working
  return AdminBotText.ClearRunTime(
    formatMoment(startedAt),
    trigger === RunTrigger.Manual ? `${state} (${StateLabel.manual})` : state
  )
}

function postLine(post: Post): string {
  return post.state === PostState.Published
    ? AdminBotText.ClearPostOnChannels(
        post.id,
        StateLabel[post.state],
        messagesOf(post)
          .map(({ channel }) => channel.address)
          .join(', ')
      )
    : AdminBotText.ClearPost(post.id, StateLabel[post.state])
}

/** What was deleted, the check of what is left, and what the next run does after the newest one is cleared. */
function clearedRun({ runId, wasNewest, messages, erased, left }: ClearedRun): string {
  const { posts, newsItems, candidates, outlets } = erased
  const { removed, staying } = outlets
  return [
    AdminBotText.Cleared(runId),
    AdminBotText.ClearedCounts({ messages, posts, newsItems, candidates, outlets: removed.length }),
    ...(removed.length === 0 ? [] : [AdminBotText.ClearedOutlets(removed.join(', '))]),
    ...(staying.length === 0 ? [] : [AdminBotText.ClearedOutletsStay(staying.join(', '))]),
    ...(removed.length + staying.length === 0 ? [AdminBotText.ClearNoOutlets] : []),
    checkLine(runId, left),
    ...(wasNewest ? [AdminBotText.ClearedNewest] : [])
  ].join('\n')
}

function checkLine(runId: string, left: ClearedRun['left']): string {
  if (left === undefined) {
    return AdminBotText.ClearNotChecked(runId)
  }
  return left.length === 0
    ? AdminBotText.ClearNothingLeft
    : AdminBotText.ClearLeft(
        runId,
        left.map(({ collection, documents }) => `${collection} — ${String(documents)}`).join(', ')
      )
}
