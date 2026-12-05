import { MessageDeleteFailed } from '../../../../src/application/errors/message-delete-failed'
import type { MessageDeleter } from '../../../../src/application/ports/message-deleter'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import { DeleteOutcome, DeletePost } from '../../../../src/application/post/delete-post'
import type { Channel } from '../../../../src/domain/channel'
import { Network } from '../../../../src/domain/network'
import type { Post } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'

const now = new Date('2026-12-05T08:00:00Z')
const at = (address: string): Channel => ({ network: Network.Telegram, address })
const base = {
  id: 'ABC234',
  runId: 'run-1',
  listedItemIds: ['a'],
  skippedItemIds: [],
  composedAt: new Date('2026-12-02T07:00:00Z')
}
const published: Post = {
  ...base,
  state: PostState.Published,
  publishedAt: new Date('2026-12-02T07:05:00Z'),
  messages: [
    { channel: at('@a'), messageIds: ['1', '2'] },
    { channel: at('@b'), messageIds: ['7'] }
  ]
}

class MemoryPosts implements Pick<PostRepository, 'findById' | 'save'> {
  saved: Post[] = []
  constructor(private readonly post: Post | undefined) {}
  findById(): Promise<Post | undefined> {
    return Promise.resolve(this.post)
  }
  save(post: Post): Promise<void> {
    this.saved.push(post)
    return Promise.resolve()
  }
}

class FakeDeleter implements MessageDeleter {
  readonly deleted: string[] = []
  failing: ((channel: Channel, messageId: string) => Error | undefined) | undefined
  deleteMessage(channel: Channel, messageId: string): Promise<void> {
    const error = this.failing?.(channel, messageId)
    if (error) {
      return Promise.reject(error)
    }
    this.deleted.push(`${channel.address}/${messageId}`)
    return Promise.resolve()
  }
}

function setup(post: Post | undefined): {
  posts: MemoryPosts
  deleter: FakeDeleter
  warnings: object[]
  useCase: DeletePost
} {
  const posts = new MemoryPosts(post)
  const deleter = new FakeDeleter()
  const warnings: object[] = []
  const useCase = new DeletePost({
    posts,
    deleter,
    clock: { now: () => now },
    log: { warn: (fields) => warnings.push(fields) }
  })
  return { posts, deleter, warnings, useCase }
}

describe('DeletePost', () => {
  it('deletes every message of every channel and stores the post as deleted with the time', async () => {
    const { posts, deleter, useCase } = setup(published)
    expect(await useCase.delete('ABC234')).toEqual({ outcome: DeleteOutcome.Deleted })
    expect(deleter.deleted).toEqual(['@a/1', '@a/2', '@b/7'])
    expect(posts.saved).toEqual([{ ...published, state: PostState.Deleted, deletedAt: now }])
  })

  it('deletes the media left in a channel that missed the post, and keeps the misses on the deleted post', async () => {
    const missed = [{ channel: at('@c'), reason: 'text failed', messageIds: ['30'] }]
    const { posts, deleter, useCase } = setup({ ...published, missed })
    expect(await useCase.delete('ABC234')).toEqual({ outcome: DeleteOutcome.Deleted })
    expect(deleter.deleted).toEqual(['@a/1', '@a/2', '@b/7', '@c/30'])
    expect(posts.saved).toEqual([{ ...published, missed, state: PostState.Deleted, deletedAt: now }])
  })

  it('does nothing for a post that is already deleted', async () => {
    const { posts, deleter, useCase } = setup({ ...published, state: PostState.Deleted, deletedAt: now })
    expect(await useCase.delete('ABC234')).toEqual({ outcome: DeleteOutcome.AlreadyDeleted })
    expect(deleter.deleted).toEqual([])
    expect(posts.saved).toEqual([])
  })

  it('reports an unknown post id', async () => {
    expect(await setup(undefined).useCase.delete('NONE22')).toEqual({ outcome: DeleteOutcome.NotFound })
  })

  it.each([
    [{ ...base, state: PostState.Composed }],
    [{ ...base, state: PostState.Rejected, rejectedAt: now, rejectionReason: 'x' }]
  ] as [Post][])('reports a post that was never published', async (post) => {
    const { posts, deleter, useCase } = setup(post)
    expect(await useCase.delete('ABC234')).toEqual({ outcome: DeleteOutcome.NotPublished })
    expect(deleter.deleted).toEqual([])
    expect(posts.saved).toEqual([])
  })

  it('goes on past a message that fails, keeps the post published, logs and returns the failures', async () => {
    const { posts, deleter, warnings, useCase } = setup(published)
    deleter.failing = (channel, id) =>
      channel.address === '@a' && id === '1' ? new MessageDeleteFailed('Telegram refused') : undefined

    const result = await useCase.delete('ABC234')

    expect(result).toEqual({
      outcome: DeleteOutcome.Failed,
      failures: [{ channel: at('@a'), messageId: '1', reason: 'a message could not be deleted: Telegram refused' }]
    })
    expect(deleter.deleted).toEqual(['@a/2', '@b/7'])
    expect(posts.saved).toEqual([])
    expect(warnings).toEqual([{ postId: 'ABC234', failures: expect.any(Array) as unknown[] }])
  })

  it('does not hide an error that is not a failed deletion', async () => {
    const { deleter, useCase } = setup(published)
    deleter.failing = () => new TypeError('a bug')
    await expect(useCase.delete('ABC234')).rejects.toThrow('a bug')
  })
})
