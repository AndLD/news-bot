import type { Network } from './network'

/** A group or a channel on a social network that news-bot publishes to. */
export interface Channel {
  readonly network: Network
  /** The address of the channel on its network (on Telegram, an @username, a -100… id, or a -100…/<topic id> topic of a forum group). */
  readonly address: string
}

/** The ids that a network gave the messages of one post in one channel, in the order they were sent. */
export interface ChannelMessages {
  readonly channel: Channel
  readonly messageIds: readonly string[]
}

/** A channel that did not get the post whole: why, and the ids of the messages that did go out there before it failed (the media sent before its text failed). */
export interface MissedChannel {
  readonly channel: Channel
  readonly reason: string
  readonly messageIds: readonly string[]
}

/** The key of a channel, unique across the networks: the network and the address. */
export function channelKey(channel: Channel): string {
  return `${channel.network}:${channel.address}`
}

/** Whether two values name the same channel. */
export function isSameChannel(a: Channel, b: Channel): boolean {
  return channelKey(a) === channelKey(b)
}
