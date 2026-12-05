import { CheckPostLanguage } from '../../../src/application/language/check-post-language'
import { PublishOutcome, PublishRunPost } from '../../../src/application/post/publish-run-post'
import { ResendOutcome, ResendPost } from '../../../src/application/post/resend-post'
import { NewsItemState } from '../../../src/domain/news-item-state'
import { PostState } from '../../../src/domain/post-state'
import type { PostTemplate } from '../../../src/domain/post-template'
import { NO_WRITING } from '../../../src/domain/post-writing'
import type { Topic } from '../../../src/domain/topic'
import { MongoNewsItemRepository } from '../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoPostRepository } from '../../../src/infrastructure/mongodb/mongo-post-repository'
import { TelegramPublisher } from '../../../src/infrastructure/telegram/telegram-publisher'
import { aNewsItem } from '../../support/builders/news-item'
import { aSource, sourcesOf } from '../../support/builders/source'
import { FakeLanguageModel } from '../../support/fakes/fake-language-model'
import { TelegramMethod, TelegramStub } from '../../support/stubs/telegram-stub'
import { useTestDatabase } from '../support/test-database'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const now = new Date('2026-12-05T09:00:00Z')
const topics: Topic[] = [{ id: 'economy', name: 'Економіка', parts: [] }]
const template: PostTemplate = {
  header: { text: 'Новини за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title}', style: 'plain' }
}
const ok = (ref: string): object => ({ ref, problems: [], corrected: null })

describe('ResendPost against the store and the stub Telegram (task 6.12)', () => {
  const db = useTestDatabase()
  const stub = new TelegramStub()
  let posts: MongoPostRepository
  let items: MongoNewsItemRepository
  let model: FakeLanguageModel
  let publishRunPost: PublishRunPost
  let useCase: ResendPost

  beforeAll(async () => {
    await stub.start()
    posts = new MongoPostRepository(db(), Math.random)
    await posts.ensureIndexes()
    items = new MongoNewsItemRepository(db())
  })
  beforeEach(() => {
    model = new FakeLanguageModel()
    const clock = { now: () => now }
    publishRunPost = new PublishRunPost({
      items,
      posts,
      writePost: { write: () => Promise.resolve(NO_WRITING) },
      checkLanguage: new CheckPostLanguage(model, posts, clock, { nonUkrainianLetters: [], notes: [] }),
      publisher: new TelegramPublisher({
        token: TOKEN,
        apiUrl: stub.url,
        channels: ['@news'],
        logger: { warn: () => undefined }
      }),
      clock,
      topics,
      template,
      newsLimit: 1
    })
    useCase = new ResendPost({
      posts,
      items,
      deliver: publishRunPost,
      clock,
      topics,
      sources: sourcesOf([aSource({ search: () => Promise.resolve([]) })]),
      fixedItems: { fill: () => Promise.resolve({ filled: [], failed: [] }), searches: 0 }
    })
  })
  afterEach(() => {
    stub.clearRequests()
  })
  afterAll(() => stub.stop())

  /** A run's post that Telegram refused: it stays composed, its items listed or skipped. */
  async function storeRefusedPost(): Promise<string> {
    await items.addNew([
      aNewsItem({
        id: 'rate',
        runId: 'run-1',
        link: 'https://example.com/rate',
        title: 'НБУ зберіг ставку',
        importance: 5
      }),
      aNewsItem({ id: 'budget', runId: 'run-1', link: 'https://example.com/budget', title: 'Бюджет', importance: 1 })
    ])
    stub.failNext(TelegramMethod.SendMessage, { error_code: 400, description: 'Bad Request: ENTITIES_TOO_LONG' })
    model.reply({ answer: { texts: [ok('t1')] } })
    const result = await publishRunPost.publish('run-1')
    expect(result.outcome).toBe(PublishOutcome.NotDelivered)
    stub.clearRequests()
    return 'post' in result ? result.post.id : ''
  }

  it('publishes a post that reached no channel and stores it with its message ids, its items as they were', async () => {
    const id = await storeRefusedPost()
    model.reply({ answer: { texts: [ok('t1')] } })

    const result = await useCase.resend(id)

    expect(result.outcome).toBe(PublishOutcome.Published)
    const sent = stub.calls(TelegramMethod.SendMessage)
    expect(sent).toHaveLength(1)
    expect(String(sent[0]?.params['text'])).toContain('НБУ зберіг ставку')
    expect(String(sent[0]?.params['text'])).not.toContain('Бюджет')
    const stored = await posts.findById(id)
    expect(stored).toMatchObject({
      state: PostState.Published,
      listedItemIds: ['rate'],
      skippedItemIds: ['budget'],
      publishedAt: now,
      messages: [{ channel: { address: '@news' }, messageIds: [expect.any(String)] }]
    })
    expect((await items.ofRun('run-1')).map((item) => [item.id, item.state])).toEqual([
      ['rate', NewsItemState.Listed],
      ['budget', NewsItemState.Skipped]
    ])
  })

  it('leaves a post that again reaches no channel composed, and refuses a published one', async () => {
    const id = await storeRefusedPost()
    stub.failNext(TelegramMethod.SendMessage, { error_code: 400, description: 'Bad Request: ENTITIES_TOO_LONG' })
    model.reply({ answer: { texts: [ok('t1')] } }, { answer: { texts: [ok('t1')] } })

    expect((await useCase.resend(id)).outcome).toBe(PublishOutcome.NotDelivered)
    expect(await posts.findById(id)).toMatchObject({ state: PostState.Composed })

    expect((await useCase.resend(id)).outcome).toBe(PublishOutcome.Published)
    expect(await useCase.resend(id)).toEqual({ outcome: ResendOutcome.NotComposed, state: PostState.Published })
  })
})
