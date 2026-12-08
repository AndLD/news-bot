import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import type { ChannelMessages } from '../../../../src/domain/channel'
import { Network } from '../../../../src/domain/network'
import { type ComposedPost, deletePost, publishPost, rejectPost } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'
import { MongoPostRepository } from '../../../../src/infrastructure/mongodb/mongo-post-repository'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

const at = (iso: string): Date => new Date(iso)
const fields = {
  runId: 'run-1',
  listedItemIds: ['a', 'b'],
  skippedItemIds: ['c'],
  composedAt: at('2026-11-20T05:01:00Z')
}
const messages: ChannelMessages[] = [
  { channel: { network: Network.Telegram, address: '@news' }, messageIds: ['10', '11'] },
  { channel: { network: Network.Telegram, address: '-1009876543210' }, messageIds: ['7'] }
]

/** A random source that gives the values in turn, then 0.5 forever. */
const randomOf =
  (...values: number[]): (() => number) =>
  () =>
    values.shift() ?? 0.5

describe('MongoPostRepository', () => {
  const db = useTestDatabase()
  let repository: MongoPostRepository

  beforeAll(async () => {
    repository = new MongoPostRepository(db(), Math.random)
    await repository.ensureIndexes()
  })

  it('stores a composed post under a short post id with its listed and skipped items', async () => {
    const post = await repository.add(fields)
    expect(post).toEqual({ ...fields, id: expect.stringMatching(/^[2-9A-Z]{6}$/) as string, state: PostState.Composed })
    expect(await repository.findById(post.id)).toEqual(post)
  })

  it('stores the reason of a rejection without the secrets in it', async () => {
    const post = await repository.add(fields)

    await repository.save(
      rejectPost(post, 'mongodb://bot:made-up-password@host/db refused', at('2026-11-20T05:02:00Z'))
    )

    expect(await repository.findById(post.id)).toMatchObject({
      rejectionReason: 'mongodb://bot:[redacted]@host/db refused'
    })
  })

  it('draws another post id when the first is taken', async () => {
    const taken = await new MongoPostRepository(db(), randomOf(0, 0, 0, 0, 0, 0)).add(fields)
    const next = await new MongoPostRepository(db(), randomOf(0, 0, 0, 0, 0, 0)).add(fields)
    expect(taken.id).toBe('222222')
    expect(next.id).toBe('HHHHHH')
  })

  it('gives up after five taken post ids', async () => {
    const fixed = new MongoPostRepository(db(), () => 0)
    await fixed.add(fields)
    await expect(fixed.add(fields)).rejects.toThrow('the store failed to store a new post')
  })

  it('keeps the message ids of every channel, and the deletion time with them', async () => {
    const published = publishPost(await repository.add(fields), messages, at('2026-12-01T05:02:00Z'))
    await repository.save(published)
    expect(await repository.findById(published.id)).toEqual(published)

    const deleted = deletePost(published, at('2026-12-04T05:02:00Z'))
    await repository.save(deleted)
    expect(await repository.findById(published.id)).toEqual(deleted)
  })

  it('keeps the channels that missed the post and the media that went out there, through the deletion', async () => {
    const missed = [
      { channel: { network: Network.Telegram, address: '@late' }, reason: 'the text was refused', messageIds: ['31'] },
      {
        channel: { network: Network.Telegram, address: '@down' },
        reason: 'Telegram could not be reached',
        messageIds: []
      }
    ]
    const published = publishPost(await repository.add(fields), messages, at('2026-12-01T05:02:00Z'), missed)
    await repository.save(published)
    expect(await repository.findById(published.id)).toEqual(published)

    const deleted = deletePost(published, at('2026-12-04T05:02:00Z'))
    await repository.save(deleted)
    expect(await repository.findById(published.id)).toMatchObject({ state: PostState.Deleted, missed })
  })

  it('keeps the reason of a rejection', async () => {
    const rejected = rejectPost(await repository.add(fields), 'орфографія: «новиа»', at('2026-12-01T05:02:00Z'))
    await repository.save(rejected)
    expect(await repository.findById(rejected.id)).toEqual(rejected)
  })

  it('finds no post that was not stored, and refuses to save one', async () => {
    expect(await repository.findById('ZZZZZZ')).toBeUndefined()
    const post = await repository.add(fields)
    await expect(repository.save({ ...post, id: 'ZZZZZZ' })).rejects.toThrow('the store failed to save the post ZZZZZZ')
  })

  it('lists the published posts published before a time, oldest first', async () => {
    const publishAt = async (iso: string): Promise<string> => {
      const post = publishPost(await repository.add(fields), messages, at(iso))
      await repository.save(post)
      return post.id
    }
    const recent = await publishAt('2026-12-03T05:00:00Z')
    const oldest = await publishAt('2026-11-28T05:00:00Z')
    const older = await publishAt('2026-11-29T05:00:00Z')
    const edge = await publishAt('2026-11-30T05:00:00Z')
    const deleted = deletePost(
      publishPost(await repository.add(fields), messages, at('2026-11-27T05:00:00Z')),
      at('2026-11-30T06:00:00Z')
    )
    await repository.save(deleted)
    await repository.add(fields)

    const due = await repository.publishedBefore(at('2026-11-30T05:00:00Z'))
    expect(due.map((post) => post.id)).toEqual([oldest, older])
    expect(due.map((post) => post.id)).not.toContain(edge)
    expect(due.map((post) => post.id)).not.toContain(recent)
    expect(due[0]?.messages).toEqual(messages)
  })

  it('gives the generated texts of the last posts that have one, newest first, whatever their state (task 6.14)', async () => {
    const add = (iso: string, text?: string): Promise<ComposedPost> =>
      repository.add({ ...fields, composedAt: at(iso), ...(text === undefined ? {} : { generatedText: text }) })
    const second = await add('2026-12-02T05:00:00Z', 'Друге')
    await add('2026-12-04T05:00:00Z')
    await add('2026-12-03T05:00:00Z', 'Третє')
    await add('2026-12-01T05:00:00Z', 'Перше')
    await repository.save(
      deletePost(publishPost(second, messages, at('2026-12-02T05:01:00Z')), at('2026-12-05T05:00:00Z'))
    )

    expect(await repository.lastGeneratedTexts(30)).toEqual(['Третє', 'Друге', 'Перше'])
    expect(await repository.lastGeneratedTexts(2)).toEqual(['Третє', 'Друге'])
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoPostRepository(client.db(workerDatabaseName()), Math.random)
    await client.close()
    await expect(closed.add(fields)).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.publishedBefore(at('2026-12-01T00:00:00Z'))).rejects.toThrow(
      'the store failed to read the posts due for deletion'
    )
    await expect(closed.lastGeneratedTexts(30)).rejects.toBeInstanceOf(StoreFailed)
  })
})
