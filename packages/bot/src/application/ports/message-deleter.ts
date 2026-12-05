import type { Channel } from '../../domain/channel'

/** Deletes one published message from its channel. */
export interface MessageDeleter {
  /** Resolves when the message is gone, also when it was gone before; rejects with a `MessageDeleteFailed` when it cannot be deleted. */
  deleteMessage(channel: Channel, messageId: string): Promise<void>
}
