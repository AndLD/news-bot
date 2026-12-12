import { PublishOutcome } from '../../application/post/publish-run-post'
import type { RunResult } from '../../application/search/search-runner'
import { RunOutcome } from '../../domain/run-outcome'
import { AdminBotText } from './admin-bot-texts'
import { failedFixedItemsLine } from './format-fixed-items'
import { partialDeliveryText } from './format-partial-delivery'
import { failedSourcesLine } from './format-sources'

/** The most characters of an error or a rejection reason the answer shows. */
const REASON_LENGTH = 200

/**
 * The answer to `/run` once the run ends: the news items found and taken, then the post id, or why nothing was published, with the channels
 * that got only part of the post (I-33), then the sources
 * that failed in the run, the fixed items it left out (task 8.6) and why the footer shows its fallback (task 6.14), if any.
 */
export function formatRunResult({ run, post }: RunResult): string {
  const failed = failedSourcesLine(run.failedSources, REASON_LENGTH)
  const leftOut = failedFixedItemsLine(run.failedFixedItems, REASON_LENGTH)
  return [
    AdminBotText.RunFinished(run.counts.found, run.counts.taken),
    postLine({ run, post }),
    ...(failed === undefined ? [] : [failed]),
    ...(leftOut === undefined ? [] : [leftOut]),
    ...fallbackLine(post)
  ].join('\n')
}

/** Why the footer of the post shows its fallback instead of a generated text, when it does. */
function fallbackLine(post: RunResult['post']): string[] {
  return post.outcome === PublishOutcome.NoPost || post.generatedTextProblem === undefined
    ? []
    : [AdminBotText.GeneratedTextFailed(post.generatedTextProblem.slice(0, REASON_LENGTH))]
}

function postLine({ run, post }: RunResult): string {
  if (run.outcome === RunOutcome.Failed) {
    return AdminBotText.RunFailed(run.error.slice(0, REASON_LENGTH))
  }
  switch (post.outcome) {
    case PublishOutcome.NoPost:
      return AdminBotText.RunNoNews
    case PublishOutcome.Published: {
      const published = AdminBotText.RunPublished(post.post.id, post.post.listedItemIds.length)
      const partial = partialDeliveryText(post.post, (reason) => reason.slice(0, REASON_LENGTH))
      return partial === undefined ? published : `${published}\n${partial}`
    }
    case PublishOutcome.Rejected:
      return AdminBotText.RunRejected(post.post.id, post.post.rejectionReason.slice(0, REASON_LENGTH))
    case PublishOutcome.NotDelivered:
      return AdminBotText.RunNotDelivered(post.post.id)
  }
}
