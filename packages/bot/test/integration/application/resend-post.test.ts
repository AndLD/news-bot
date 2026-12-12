import { CheckPostLanguage } from '../../../src/application/language/check-post-language'
import { PublishOutcome, PublishRunPost } from '../../../src/application/post/publish-run-post'
import { ResendOutcome, ResendPost } from '../../../src/application/post/resend-post'
import { SendPostRest } from '../../../src/application/post/send-post-rest'
import { MediaKind } from '../../../src/domain/media-kind'
import { Network } from '../../../src/domain/network'
import type { PublishedPost } from '../../../src/domain/post'
import { WriteGeneratedText } from '../../../src/application/writing/write-generated-text'
import { NewsItemState } from '../../../src/domain/news-item-state'
import { PostState } from '../../../src/domain/post-state'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { startSearchRun } from '../../../src/domain/search-run'
import { createTimeWindow } from '../../../src/domain/time-window'
import type { PostTemplate } from '../../../src/domain/post-template'
import { NO_WRITING } from '../../../src/domain/post-writing'
import type { Topic } from '../../../src/domain/topic'
import { MongoNewsItemRepository } from '../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoPostRepository } from '../../../src/infrastructure/mongodb/mongo-post-repository'
import { MongoSearchRunRepository } from '../../../src/infrastructure/mongodb/mongo-search-run-repository'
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
  subheader: { text: 'з {since} до {until}', style: 'plain' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title}', style: 'plain' }
}
const ok = (ref: string): object => ({ ref, problems: [], corrected: null, ukrainian: true })

describe('ResendPost against the store and the stub Telegram (task 6.12)', () => {
  const db = useTestDatabase()
  const stub = new TelegramStub()
  let posts: MongoPostRepository
  let items: MongoNewsItemRepository
  let runs: MongoSearchRunRepository
  let model: FakeLanguageModel
  let publishRunPost: PublishRunPost
  let useCase: ResendPost

  beforeAll(async () => {
    await stub.start()
    posts = new MongoPostRepository(db(), Math.random)
    await posts.ensureIndexes()
    items = new MongoNewsItemRepository(db())
    runs = new MongoSearchRunRepository(db())
  })
  beforeEach(() => {
    model = new FakeLanguageModel()
    const clock = { now: () => now }
    publishRunPost = new PublishRunPost({
      items,
      posts,
      runs,
      writePost: { write: () => Promise.resolve(NO_WRITING) },
      writeGeneratedText: new WriteGeneratedText(model, posts),
      checkLanguage: new CheckPostLanguage(
        model,
        posts,
        clock,
        { nonUkrainianLetters: [], notes: [] },
        { info: () => undefined, warn: () => undefined }
      ),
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
      fixedItems: { fill: () => Promise.resolve({ filled: [], failed: [] }), searchesOn: () => 0 }
    })
  })
  afterEach(() => {
    stub.clearRequests()
  })
  afterAll(() => stub.stop())

  /** A run's post that Telegram refused: it stays composed, its items listed or skipped. */
  async function storeRefusedPost(): Promise<string> {
    const window = createTimeWindow(new Date('2026-12-03T17:54:00Z'), new Date('2026-12-04T05:00:00Z'))
    await runs.save(startSearchRun('run-1', window, window.to, RunTrigger.Scheduled))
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
    // The window of the post's own run, not of the moment it is sent again (task 6.13, I-32)
    expect(String(sent[0]?.params['text'])).toContain('Новини за 5 грудня</b>\nз 19:54 3 грудня до 07:00 4 грудня')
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

  describe('a post a channel got only part of (I-33)', () => {
    const MINUTE_MS = 60_000
    let sleeps: number[]
    let sendPostRest: SendPostRest

    /** The run of 2026-12-09 19:00, anonymised: its post goes out as a photo and a text, to two channels, the one that fails first. */
    async function publishToTwoChannels(): Promise<ReturnType<PublishRunPost['publish']>> {
      const window = createTimeWindow(new Date('2026-12-09T14:00:00Z'), new Date('2026-12-09T17:00:00Z'))
      await runs.save(startSearchRun('run-1', window, window.to, RunTrigger.Scheduled))
      await items.addNew([
        aNewsItem({ id: 'rate', runId: 'run-1', link: 'https://example.com/rate', title: 'НБУ зберіг ставку' })
      ])
      const publisher = new TelegramPublisher({
        token: TOKEN,
        apiUrl: stub.url,
        channels: ['-100777', '@news'],
        logger: { warn: () => undefined },
        sleep: () => Promise.resolve()
      })
      const clock = { now: () => now }
      sleeps = []
      sendPostRest = new SendPostRest({
        posts,
        publisher,
        log: { info: () => undefined, warn: () => undefined },
        laterWaitsMs: [2 * MINUTE_MS, 3 * MINUTE_MS],
        sleep: (ms) => {
          sleeps.push(ms)
          return Promise.resolve()
        }
      })
      useCase = new ResendPost({
        posts,
        items,
        deliver: publishRunPost,
        clock,
        topics,
        sources: sourcesOf([aSource({ search: () => Promise.resolve([]) })]),
        sendRest: sendPostRest
      })
      model.reply({ answer: { texts: [ok('t1')] } })
      return new PublishRunPost({
        items,
        posts,
        runs,
        writePost: { write: () => Promise.resolve(NO_WRITING) },
        writeGeneratedText: new WriteGeneratedText(model, posts),
        checkLanguage: new CheckPostLanguage(
          model,
          posts,
          clock,
          { nonUkrainianLetters: [], notes: [] },
          { info: () => undefined, warn: () => undefined }
        ),
        publisher,
        clock,
        topics,
        template: { ...template, media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' } },
        newsLimit: 1
      }).publish('run-1')
    }

    const brokenThreeTimes = (rounds = 1): void => {
      for (let count = 0; count < 3 * rounds; count++) {
        stub.breakNext(TelegramMethod.SendMessage)
      }
    }
    const chatsOf = (method: string): unknown[] => stub.calls(method).map((call) => call.params['chat_id'])

    it('records a channel whose text met a broken connection after its photo as partly delivered, and sends the rest later', async () => {
      // As on 2026-12-09: the first message went out, the next one met a dropped connection on every try
      stub.clearRequests()
      brokenThreeTimes()

      const result = await publishToTwoChannels()

      expect(result.outcome).toBe(PublishOutcome.Published)
      const published = (result as { post: PublishedPost }).post
      expect(chatsOf(TelegramMethod.SendPhoto)).toEqual(['-100777', '@news'])
      expect(published.messages).toEqual([
        {
          channel: { network: Network.Telegram, address: '@news' },
          messageIds: [expect.any(String), expect.any(String)]
        }
      ])
      expect(published.missed).toEqual([
        {
          channel: { network: Network.Telegram, address: '-100777' },
          reason: expect.stringMatching(
            /^Telegram could not be reached for sendMessage \(\w+\), tries made: 3$/
          ) as string,
          messageIds: [expect.any(String)]
        }
      ])
      expect(await posts.findById(published.id)).toMatchObject({ rendered: { media: { kind: MediaKind.Photo } } })
      stub.clearRequests()

      const completed = await sendPostRest.later(published)

      expect(sleeps).toEqual([2 * MINUTE_MS])
      expect(chatsOf(TelegramMethod.SendPhoto)).toEqual([])
      expect(chatsOf(TelegramMethod.SendMessage)).toEqual(['-100777'])
      const stored = await posts.findById(published.id)
      expect(stored).toEqual(completed)
      expect(stored).toMatchObject({
        state: PostState.Published,
        missed: [],
        messages: [
          ...published.messages,
          {
            channel: { network: Network.Telegram, address: '-100777' },
            messageIds: [published.missed?.[0]?.messageIds[0], expect.any(String)]
          }
        ]
      })
      expect(stored).not.toHaveProperty('rendered')
    })

    it('stays partly delivered when the later sends fail too, and /resend sends the rest from the first unsent message', async () => {
      brokenThreeTimes()
      const published = ((await publishToTwoChannels()) as { post: PublishedPost }).post
      // Each later send meets a broken connection on its 3 tries too
      brokenThreeTimes(2)

      const after = await sendPostRest.later(published)

      expect(sleeps).toEqual([2 * MINUTE_MS, 3 * MINUTE_MS])
      expect(after.missed).toEqual([published.missed?.[0]])
      stub.clearRequests()

      const resent = await useCase.resend(published.id)

      expect(resent).toMatchObject({ outcome: ResendOutcome.RestSent, post: { missed: [] } })
      expect(chatsOf(TelegramMethod.SendMessage)).toEqual(['-100777'])
      expect(chatsOf(TelegramMethod.SendPhoto)).toEqual([])
      expect(await useCase.resend(published.id)).toEqual({
        outcome: ResendOutcome.NotComposed,
        state: PostState.Published
      })
    })
  })
})
