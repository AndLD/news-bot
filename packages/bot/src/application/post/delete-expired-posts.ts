import { retentionCutoff } from '../../domain/retention-cutoff'
import type { Clock } from '../ports/clock'
import type { PostRepository } from '../ports/post-repository'
import { DeleteOutcome, type DeletePost } from './delete-post'

/** What one pass of the retention job did. */
export interface RetentionPass {
  /** The published posts older than the retention period. */
  readonly expired: number
  /** How many of them are now deleted (a post another pass deleted meanwhile counts). */
  readonly deleted: number
  /** How many could not be deleted from every channel; the next pass tries them again. */
  readonly failed: number
}

export interface DeleteExpiredPostsDependencies {
  readonly posts: Pick<PostRepository, 'publishedBefore'>
  readonly deletePost: Pick<DeletePost, 'delete'>
  readonly clock: Clock
  /** The retention period, in days. */
  readonly retentionDays: number
}

/**
 * Deletes the published posts older than the retention period, oldest first
 * ([publishing: deletion](../../../../../docs/product/publishing.md#deletion-after-the-retention-period), task 5.2). A post that cannot be
 * deleted does not stop the others and stays published, so the next pass finds it again.
 */
export class DeleteExpiredPosts {
  constructor(private readonly dependencies: DeleteExpiredPostsDependencies) {}

  async run(): Promise<RetentionPass> {
    const { posts, deletePost, clock, retentionDays } = this.dependencies
    const expired = await posts.publishedBefore(retentionCutoff(clock.now(), retentionDays))
    let deleted = 0
    let failed = 0
    for (const post of expired) {
      const result = await deletePost.delete(post.id)
      if (result.outcome === DeleteOutcome.Failed) {
        failed += 1
      } else {
        deleted += 1
      }
    }
    return { expired: expired.length, deleted, failed }
  }
}
