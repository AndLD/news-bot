import type { Channel, ChannelMessages, MissedChannel } from '../../domain/channel'
import type { RestFailure } from '../../domain/post'
import type { RenderedPost } from '../../domain/render-post'

/** A channel the post did not reach whole: why, and the ids of the messages that did go out there before it failed. */
export type ChannelFailure = MissedChannel

/** What publishing a post came to: the ids of its messages in each channel that has it whole, and the channels that failed. */
export interface Publication {
  readonly delivered: readonly ChannelMessages[]
  readonly failed: readonly ChannelFailure[]
}

/** What sending the rest of a post to a channel came to: the ids of the messages that went out, in order, and why it stopped, if it did. */
export interface RestDelivery {
  readonly messageIds: readonly string[]
  readonly failure?: RestFailure
}

/** Sends a rendered post to every configured channel of a network; a channel that fails does not stop the others. */
export interface Publisher {
  publish(post: RenderedPost): Promise<Publication>
  /**
   * Sends the messages of `post` to one channel from the one at `from` on (counted from 0, its media first), in order, as `publish` sends
   * them (I-33).
   */
  sendRest(post: RenderedPost, channel: Channel, from: number): Promise<RestDelivery>
}
