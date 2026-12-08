import type { Channel, ChannelMessages } from '../../domain/channel'
import type { PublishedPost } from '../../domain/post'
import { MessageDeleteFailed } from '../errors/message-delete-failed'
import type { MessageDeleter } from '../ports/message-deleter'

/** A message that could not be deleted, and why. */
export interface MessageFailure {
  readonly channel: Channel
  readonly messageId: string
  readonly reason: string
}

/** The messages of a post in every channel; those of a channel that missed the post whole (the media sent before its text failed) are there too. */
export function messagesOf(post: Pick<PublishedPost, 'messages' | 'missed'>): readonly ChannelMessages[] {
  return [...post.messages, ...(post.missed ?? [])].filter(({ messageIds }) => messageIds.length > 0)
}

/**
 * Deletes every message of the post from every channel; a message already gone counts as deleted, and one that cannot be deleted does not stop
 * the others. Returns those that could not be deleted; it changes nothing in the store.
 */
export async function deleteMessages(post: PublishedPost, deleter: MessageDeleter): Promise<MessageFailure[]> {
  const failures: MessageFailure[] = []
  for (const { channel, messageIds } of messagesOf(post)) {
    for (const messageId of messageIds) {
      try {
        await deleter.deleteMessage(channel, messageId)
      } catch (error) {
        if (!(error instanceof MessageDeleteFailed)) {
          throw error
        }
        failures.push({ channel, messageId, reason: error.message })
      }
    }
  }
  return failures
}
