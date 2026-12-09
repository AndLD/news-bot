import { DeleteOutcome, DeletePost } from '../../../src/application/post/delete-post'
import { Network } from '../../../src/domain/network'
import { publishPost } from '../../../src/domain/post'
import { PostState } from '../../../src/domain/post-state'
import { MongoPostRepository } from '../../../src/infrastructure/mongodb/mongo-post-repository'
import { TelegramMessageDeleter } from '../../../src/infrastructure/telegram/telegram-message-deleter'
import { TelegramMethod, TelegramStub } from '../../support/stubs/telegram-stub'
import { useTestDatabase } from '../support/test-database'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const now = new Date('2026-12-05T08:00:00Z')
const telegram = (address: string): { network: typeof Network.Telegram; address: string } => ({
  network: Network.Telegram,
  address
})

describe('DeletePost against the store and the stub Telegram', () => {
  const db = useTestDatabase()
  const stub = new TelegramStub()
  let posts: MongoPostRepository
  let useCase: DeletePost
  const warnings: object[] = []

  beforeAll(async () => {
    await stub.start()
    posts = new MongoPostRepository(db(), Math.random)
    await posts.ensureIndexes()
    useCase = new DeletePost({
      posts,
      deleter: new TelegramMessageDeleter({ token: TOKEN, apiUrl: stub.url }),
      clock: { now: () => now },
      log: { warn: (fields) => warnings.push(fields) }
    })
  })
  afterEach(() => {
    stub.clearRequests()
    warnings.length = 0
  })
  afterAll(() => stub.stop())

  async function storePublishedPost(): Promise<string> {
    const composed = await posts.add({
      runId: 'run-1',
      listedItemIds: ['a'],
      skippedItemIds: [],
      composedAt: new Date('2026-12-02T07:00:00Z')
    })
    const published = publishPost(
      composed,
      [
        { channel: telegram('@one'), messageIds: ['10', '11'] },
        { channel: telegram('@two'), messageIds: ['20'] }
      ],
      new Date('2026-12-02T07:05:00Z')
    )
    await posts.save(published)
    return published.id
  }

  const deletedMessages = (): string[] =>
    stub
      .calls(TelegramMethod.DeleteMessage)
      .map((call) => `${String(call.params['chat_id'])}/${String(call.params['message_id'])}`)

  it('deletes every message of the post and stores it as deleted with the time', async () => {
    const id = await storePublishedPost()

    expect(await useCase.delete(id)).toEqual({ outcome: DeleteOutcome.Deleted })

    expect(deletedMessages()).toEqual(['@one/10', '@one/11', '@two/20'])
    expect(await posts.findById(id)).toMatchObject({ state: PostState.Deleted, deletedAt: now })
  })

  it('counts a message that is already gone as deleted', async () => {
    const id = await storePublishedPost()
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: 'Bad Request: message to delete not found'
    })

    expect(await useCase.delete(id)).toEqual({ outcome: DeleteOutcome.Deleted })
    expect(deletedMessages()).toHaveLength(3)
    expect((await posts.findById(id))?.state).toBe(PostState.Deleted)
  })

  it('keeps the post published when a message fails, and the next call deletes it', async () => {
    const id = await storePublishedPost()
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: "Bad Request: message can't be deleted"
    })

    const first = await useCase.delete(id)
    expect(first).toMatchObject({ outcome: DeleteOutcome.Failed, failures: [{ messageId: '10' }] })
    expect(deletedMessages()).toHaveLength(3)
    expect((await posts.findById(id))?.state).toBe(PostState.Published)
    expect(warnings).toHaveLength(1)

    stub.clearRequests()
    expect(await useCase.delete(id)).toEqual({ outcome: DeleteOutcome.Deleted })
    expect(deletedMessages()).toEqual(['@one/10', '@one/11', '@two/20'])
    expect((await posts.findById(id))?.state).toBe(PostState.Deleted)
  })

  it('does nothing when a post is deleted again', async () => {
    const id = await storePublishedPost()
    await useCase.delete(id)
    stub.clearRequests()

    expect(await useCase.delete(id)).toEqual({ outcome: DeleteOutcome.AlreadyDeleted })
    expect(deletedMessages()).toEqual([])
  })
})
