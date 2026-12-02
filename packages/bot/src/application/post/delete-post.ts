import type { Channel } from '../../domain/channel'
import { deletePost } from '../../domain/post'
import { PostState } from '../../domain/post-state'
import { MessageDeleteFailed } from '../errors/message-delete-failed'
import type { Clock } from '../ports/clock'
import type { MessageDeleter } from '../ports/message-deleter'
import type { PostRepository } from '../ports/post-repository'

/** What became of a request to delete a post. */
export const DeleteOutcome = {
  /** Every message is gone from every channel and the post is stored as deleted. */
  Deleted: 'deleted',
  /** The post was deleted before: nothing was done. */
  AlreadyDeleted: 'already-deleted',
  /** No post has this id. */
  NotFound: 'not-found',
  /** The post was never published (composed or rejected), so there is nothing to delete. */
  NotPublished: 'not-published',
  /** Some messages could not be deleted; the post stays published and the next attempt retries it. */
  Failed: 'failed'
} as const
export type DeleteOutcome = (typeof DeleteOutcome)[keyof typeof DeleteOutcome]

/** A message that could not be deleted, and why. */
export interface MessageFailure {
  readonly channel: Channel
  readonly messageId: string
  readonly reason: string
}

export type DeleteResult =
  | { readonly outcome: typeof DeleteOutcome.Deleted | typeof DeleteOutcome.AlreadyDeleted }
  | { readonly outcome: typeof DeleteOutcome.NotFound | typeof DeleteOutcome.NotPublished }
  | { readonly outcome: typeof DeleteOutcome.Failed; readonly failures: readonly MessageFailure[] }

/** The part of the logger the use case writes to. */
export interface DeleteLog {
  warn(fields: object, message: string): void
}

export interface DeletePostDependencies {
  readonly posts: Pick<PostRepository, 'findById' | 'save'>
  readonly deleter: MessageDeleter
  readonly clock: Clock
  readonly log: DeleteLog
}

/**
 * Deletes a post from every channel it was published to and marks it deleted in the store, with the time
 * ([publishing: deletion](../../../../../docs/product/publishing.md#deletion-after-the-retention-period), task 5.1). A message already gone counts
 * as deleted. A message that cannot be deleted does not stop the others; the failures are logged and returned, the post stays published, and the
 * next call tries again, which is safe because a message already deleted is not a failure.
 */
export class DeletePost {
  constructor(private readonly dependencies: DeletePostDependencies) {}

  async delete(postId: string): Promise<DeleteResult> {
    const { posts, deleter, clock, log } = this.dependencies
    const post = await posts.findById(postId)
    if (post === undefined) {
      return { outcome: DeleteOutcome.NotFound }
    }
    if (post.state === PostState.Deleted) {
      return { outcome: DeleteOutcome.AlreadyDeleted }
    }
    if (post.state !== PostState.Published) {
      return { outcome: DeleteOutcome.NotPublished }
    }

    const failures: MessageFailure[] = []
    // The messages of a channel that missed the post whole (the media sent before its text failed) are in the channel too
    for (const { channel, messageIds } of [...post.messages, ...(post.missed ?? [])]) {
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
    if (failures.length > 0) {
      log.warn({ postId, failures }, 'a post could not be deleted from every channel, it will be tried again')
      return { outcome: DeleteOutcome.Failed, failures }
    }
    await posts.save(deletePost(post, clock.now()))
    return { outcome: DeleteOutcome.Deleted }
  }
}
