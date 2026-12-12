import { messageCountOf, type PublishedPost } from '../../domain/post'
import { AdminBotText } from './admin-bot-texts'

/**
 * What the admin chat is told of a post that some channel got only part of (I-33): each such channel with how many of how many messages went
 * out there and why the rest did not, a warning when its last message may have gone out, and `/resend <post id>` to send the rest. Undefined
 * when every channel has the post whole. The reasons are passed through `shorten`.
 */
export function partialDeliveryText(post: PublishedPost, shorten: (reason: string) => string): string | undefined {
  const missed = post.missed ?? []
  if (missed.length === 0) {
    return undefined
  }
  const total = post.rendered === undefined ? undefined : messageCountOf(post.rendered)
  const lines = missed.map((miss) => {
    const line = AdminBotText.PartlyDeliveredChannel(
      miss.channel.address,
      miss.messageIds.length,
      total,
      shorten(miss.reason)
    )
    return miss.uncertain === true ? `${line}. ${AdminBotText.PartlyDeliveredUncertain}` : line
  })
  return AdminBotText.PartlyDelivered(post.id, lines.join('\n'))
}
