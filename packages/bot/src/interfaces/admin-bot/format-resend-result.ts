import { PublishOutcome } from '../../application/post/publish-run-post'
import { ResendOutcome, type ResendResult } from '../../application/post/resend-post'
import { AdminBotText, StateLabel } from './admin-bot-texts'
import { failedFixedItemsLine } from './format-fixed-items'
import { partialDeliveryText } from './format-partial-delivery'

/** The most characters of a rejection reason the answer shows. */
const REASON_LENGTH = 200

/**
 * The answer to `/resend <post id>` (task 6.12): the post published with the count of its items, rejected with the reason, or not delivered
 * again, then the fixed items it left out, if any; for a post a channel got only part of, whether the rest went out (I-33); or why nothing was
 * sent: no post has the id, or the post is neither composed nor partly delivered.
 */
export function formatResendResult(postId: string, result: ResendResult): string {
  switch (result.outcome) {
    case ResendOutcome.NotFound:
      return AdminBotText.PostNotFound(postId)
    case ResendOutcome.NotComposed:
      return AdminBotText.ResendNotComposed(postId, StateLabel[result.state])
    case ResendOutcome.RestSent:
      return (
        partialDeliveryText(result.post, (reason) => reason.slice(0, REASON_LENGTH)) ??
        AdminBotText.ResendRestSent(postId)
      )
  }
  const leftOut = failedFixedItemsLine(result.failedFixedItems, REASON_LENGTH)
  return [deliveryLine(postId, result), ...(leftOut === undefined ? [] : [leftOut])].join('\n')
}

function deliveryLine(postId: string, result: Exclude<ResendResult, { readonly outcome: ResendOutcome }>): string {
  switch (result.outcome) {
    case PublishOutcome.Published:
      return AdminBotText.ResendPublished(postId, result.post.listedItemIds.length)
    case PublishOutcome.Rejected:
      return AdminBotText.RunRejected(postId, result.post.rejectionReason.slice(0, REASON_LENGTH))
    case PublishOutcome.NotDelivered:
      return AdminBotText.ResendNotDelivered(postId)
  }
}
