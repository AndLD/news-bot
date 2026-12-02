import type { Channel, ChannelMessages } from '../../domain/channel'
import type { RenderedPost } from '../../domain/render-post'

/** A channel the post did not reach whole: why, and the ids of the messages that did go out there before it failed. */
export interface ChannelFailure {
  readonly channel: Channel
  readonly reason: string
  readonly messageIds: readonly string[]
}

/** What publishing a post came to: the ids of its messages in each channel that has it whole, and the channels that failed. */
export interface Publication {
  readonly delivered: readonly ChannelMessages[]
  readonly failed: readonly ChannelFailure[]
}

/** Sends a rendered post to every configured channel of a network; a channel that fails does not stop the others. */
export interface Publisher {
  publish(post: RenderedPost): Promise<Publication>
}
