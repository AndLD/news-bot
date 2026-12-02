import { DeleteOutcome, type DeletePost } from '../../../../src/application/post/delete-post'
import { DeleteExpiredPosts } from '../../../../src/application/post/delete-expired-posts'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import { Network } from '../../../../src/domain/network'
import type { PublishedPost } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'

const now = new Date('2026-12-05T09:00:00Z')
const published = (id: string): PublishedPost => ({
  id,
  runId: 'run-1',
  listedItemIds: ['a'],
  skippedItemIds: [],
  composedAt: new Date('2026-12-01T05:00:00Z'),
  state: PostState.Published,
  publishedAt: new Date('2026-12-01T05:01:00Z'),
  messages: [{ channel: { network: Network.Telegram, address: '@a' }, messageIds: ['1'] }]
})

describe('DeleteExpiredPosts', () => {
  const cutoffs: Date[] = []
  const posts: Pick<PostRepository, 'publishedBefore'> = {
    publishedBefore: (cutoff) => {
      cutoffs.push(cutoff)
      return Promise.resolve([published('P1'), published('P2'), published('P3')])
    }
  }
  const deletedIds: string[] = []
  const outcomes = new Map<string, DeleteOutcome>()
  const deletePost: Pick<DeletePost, 'delete'> = {
    delete: (id) => {
      deletedIds.push(id)
      const outcome = outcomes.get(id) ?? DeleteOutcome.Deleted
      return Promise.resolve(outcome === DeleteOutcome.Failed ? { outcome, failures: [] } : { outcome })
    }
  }

  beforeEach(() => {
    cutoffs.length = 0
    deletedIds.length = 0
    outcomes.clear()
  })

  it('deletes the posts published before the retention period, oldest first', async () => {
    const job = new DeleteExpiredPosts({ posts, deletePost, clock: { now: () => now }, retentionDays: 3 })

    expect(await job.run()).toEqual({ expired: 3, deleted: 3, failed: 0 })
    expect(cutoffs.map((cutoff) => cutoff.toISOString())).toEqual(['2026-12-02T09:00:00.000Z'])
    expect(deletedIds).toEqual(['P1', 'P2', 'P3'])
  })

  it('counts the posts that could not be deleted and goes on with the others', async () => {
    outcomes.set('P2', DeleteOutcome.Failed)
    outcomes.set('P3', DeleteOutcome.AlreadyDeleted)
    const job = new DeleteExpiredPosts({ posts, deletePost, clock: { now: () => now }, retentionDays: 1 })

    expect(await job.run()).toEqual({ expired: 3, deleted: 2, failed: 1 })
    expect(cutoffs.map((cutoff) => cutoff.toISOString())).toEqual(['2026-12-04T09:00:00.000Z'])
    expect(deletedIds).toEqual(['P1', 'P2', 'P3'])
  })
})
