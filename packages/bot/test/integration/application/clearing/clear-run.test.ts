import { ClearOutcome, type ClearResult, ClearRun } from '../../../../src/application/clearing/clear-run'
import { DeduplicateEvents } from '../../../../src/application/deduplication/deduplicate-events'
import { DropKnownLinks } from '../../../../src/application/deduplication/drop-known-links'
import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import { FindOutlets } from '../../../../src/application/outlets/find-outlets'
import { OutletSwitch } from '../../../../src/application/outlets/outlet-switch'
import { PublishOutcome, PublishRunPost } from '../../../../src/application/post/publish-run-post'
import { ResendOutcome } from '../../../../src/application/post/resend-post'
import { RecordCandidates } from '../../../../src/application/search/record-candidates'
import { RunSearch } from '../../../../src/application/search/run-search'
import { type RunResult, SearchRunner } from '../../../../src/application/search/search-runner'
import { SelectNews } from '../../../../src/application/selection/select-news'
import type { NewsCandidate } from '../../../../src/domain/news-candidate'
import { outletsWithoutRun } from '../../../../src/domain/outlet'
import { PostState } from '../../../../src/domain/post-state'
import { NO_WRITING } from '../../../../src/domain/post-writing'
import { RunOutcome } from '../../../../src/domain/run-outcome'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import { ScheduleState } from '../../../../src/domain/schedule-state'
import { CollectionName, RUN_ID_FIELD } from '../../../../src/infrastructure/mongodb/collection-name'
import { MongoCandidateRepository } from '../../../../src/infrastructure/mongodb/mongo-candidate-repository'
import { MongoFeedStateRepository } from '../../../../src/infrastructure/mongodb/mongo-feed-state-repository'
import { MongoNewsItemRepository } from '../../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoOutletRepository } from '../../../../src/infrastructure/mongodb/mongo-outlet-repository'
import { MongoPostRepository } from '../../../../src/infrastructure/mongodb/mongo-post-repository'
import { MongoRunDataRepository } from '../../../../src/infrastructure/mongodb/mongo-run-data-repository'
import { MongoScheduleStateRepository } from '../../../../src/infrastructure/mongodb/mongo-schedule-state-repository'
import { MongoSearchRunRepository } from '../../../../src/infrastructure/mongodb/mongo-search-run-repository'
import { RandomIdGenerator } from '../../../../src/infrastructure/random-id-generator'
import { TelegramMessageDeleter } from '../../../../src/infrastructure/telegram/telegram-message-deleter'
import { TelegramPublisher } from '../../../../src/infrastructure/telegram/telegram-publisher'
import { aCandidate } from '../../../support/builders/selected-candidate'
import { aSource, sourcesOf } from '../../../support/builders/source'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { anOutlet } from '../../../support/fakes/memory-outlets'
import { placesHolding, wholeStore } from '../../../support/run-id-places'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'
import { useTestDatabase } from '../../support/test-database'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const ADMINISTRATOR = 7
const OUTLET_SETTINGS = { minKeptRuns: 2, maxAdded: 30, findFeeds: false, neverAdd: [] }
const HOUR = 60 * 60_000
const silent = { info: () => undefined, warn: () => undefined, error: () => undefined }

// The runs are the real ones on a real MongoDB, a replica set as Atlas is: each test compares the whole store before a run and after its /clear
describe('clearing a run against the store and the stub Telegram (task 6.17)', () => {
  const db = useTestDatabase()
  const stub = new TelegramStub()
  let model: FakeLanguageModel
  let now: number
  let news: NewsCandidate[]
  let runner: SearchRunner
  let clearRun: ClearRun
  let data: MongoRunDataRepository
  let runs: MongoSearchRunRepository
  let outlets: MongoOutletRepository

  beforeAll(() => stub.start())
  beforeEach(async () => {
    const store = {
      items: new MongoNewsItemRepository(db()),
      candidates: new MongoCandidateRepository(db()),
      posts: new MongoPostRepository(db(), Math.random),
      feedStates: new MongoFeedStateRepository(db()),
      schedule: new MongoScheduleStateRepository(db())
    }
    const { items, candidates, posts, feedStates, schedule } = store
    runs = new MongoSearchRunRepository(db())
    outlets = new MongoOutletRepository(db())
    data = new MongoRunDataRepository(db())
    await Promise.all([...Object.values(store), runs, outlets].map((repository) => repository.ensureIndexes()))
    await schedule.save(ScheduleState.Paused)

    model = new FakeLanguageModel()
    now = new Date('2026-12-01T05:00:00Z').getTime()
    news = []
    const clock = { now: () => new Date(now) }
    const deleter = new TelegramMessageDeleter({ token: TOKEN, apiUrl: stub.url })
    clearRun = new ClearRun({
      runs,
      data,
      deleter,
      clock,
      log: silent,
      outletSettings: OUTLET_SETTINGS,
      blocked: []
    })
    runner = new SearchRunner({
      runSearch: new RunSearch({
        sources: sourcesOf([
          aSource({
            search: async () => {
              await feedStates.answered('https://a.ua/rss', news.length, clock.now())
              return news
            }
          })
        ]),
        selectNews: new SelectNews(model),
        dropKnownLinks: new DropKnownLinks(items),
        deduplicateEvents: new DeduplicateEvents(model, items),
        items,
        runs,
        clock,
        ids: new RandomIdGenerator(),
        criteria: { scope: 's', include: [{ topicId: 'economy', words: ['w'], queries: ['q'] }], exclude: [] },
        lookBackHours: 24,
        recordCandidates: new RecordCandidates({
          store: candidates,
          clock,
          log: silent,
          recording: true,
          cleanupDays: undefined
        }),
        findOutlets: new FindOutlets({
          candidates,
          outlets,
          feeds: { search: () => Promise.reject(new Error('no search of feeds here')) },
          notice: { outletsAdded: () => Promise.resolve() },
          clock,
          log: silent,
          settings: OUTLET_SETTINGS,
          blocked: []
        })
      }),
      publishRunPost: new PublishRunPost({
        items,
        posts,
        runs,
        writePost: { write: () => Promise.resolve(NO_WRITING) },
        writeGeneratedText: { write: () => Promise.resolve({ text: 'Гарного дня', problemOf: () => undefined }) },
        checkLanguage: new CheckPostLanguage(
          model,
          posts,
          clock,
          { nonUkrainianLetters: [], notes: [] },
          { info: () => undefined }
        ),
        publisher: new TelegramPublisher({
          token: TOKEN,
          apiUrl: stub.url,
          channels: ['@one', '@two'],
          logger: { warn: () => undefined }
        }),
        clock,
        topics: [{ id: 'economy', name: 'Економіка', parts: [] }],
        template: {
          header: { text: 'Новини за {date}', style: 'bold' },
          subheader: { text: 'з {fromTime} {fromDate}', style: 'plain' },
          topic: { text: '{name}', style: 'bold' },
          topicPart: { text: '{name}', style: 'italic' },
          item: { text: '• {title}', style: 'plain' }
        },
        newsLimit: 1
      }),
      resendPost: { resend: () => Promise.resolve({ outcome: ResendOutcome.NotFound }) },
      clearRun,
      scheduledRuns: { finished: () => Promise.resolve(), interrupted: () => Promise.resolve() },
      log: silent
    })
  })
  afterEach(() => {
    stub.clearRequests()
  })
  afterAll(() => stub.stop())

  const newsOf = (name: string, source: string): NewsCandidate =>
    aCandidate(name, { source, link: `https://${source}/${name}`, publishedAt: new Date(now - HOUR) })

  /** Queues the model's answers for `count` candidates: all kept, each its own event. */
  const queueSelection = (count: number): void => {
    const numbers = Array.from({ length: count }, (_, index) => String(index + 1))
    model.reply(
      {
        answer: {
          items: numbers.map((number) => ({
            ref: `c${number}`,
            verdict: 'keep',
            topicId: 'economy',
            partId: null,
            importance: 4,
            excludedGroup: null
          }))
        }
      },
      { answer: { events: numbers.map((number) => ({ refs: [`n${number}`], storedRef: null })) } }
    )
  }
  const languageOk = {
    answer: { texts: ['t1', 't2'].map((ref) => ({ ref, problems: [], corrected: null, ukrainian: true })) }
  }

  /** A run an hour after the last, which keeps news of these outlets; its post lists one of them and skips the others. */
  async function runOver(...sources: string[]): Promise<RunResult> {
    now += HOUR
    news = sources.map((source, index) => newsOf(`${String(now)}-${String(index)}`, source))
    queueSelection(news.length)
    model.reply(languageOk)
    const result = await runner.start(RunTrigger.Scheduled)
    await runner.idle()
    if (result?.post.outcome !== PublishOutcome.Published) {
      throw new Error(`the run published nothing: ${JSON.stringify(result)}`)
    }
    return result
  }

  async function clear(runId: string): Promise<ClearResult | undefined> {
    await clearRun.show(ADMINISTRATOR, runId)
    return runner.clear(ADMINISTRATOR, runId)
  }

  /** The store a test starts from: two runs, an outlet the second added, and one added by hand. */
  async function earlierRuns(): Promise<RunResult[]> {
    const earlier = [await runOver('a.ua', 'b.ua'), await runOver('a.ua', 'c.ua')]
    await outlets.save(anOutlet('hand.ua', { addedByHand: true, feedByHand: true, keptRuns: 0, topics: [] }))
    stub.clearRequests()
    return earlier
  }

  const sentMessages = (): number => stub.calls(TelegramMethod.SendMessage).length
  const deletedMessages = (): string[] =>
    stub
      .calls(TelegramMethod.DeleteMessage)
      .map(({ params }) => `${String(params['chat_id'])}/${String(params['message_id'])}`)

  it('runs on a replica set, which a transaction needs', async () => {
    expect(await db().admin().command({ hello: 1 })).toMatchObject({ setName: expect.any(String) as string })
  })

  it('leaves the store as it was before the newest run, but for the states of the feeds', async () => {
    await earlierRuns()
    const before = await wholeStore(db(), [CollectionName.FeedStates])
    const { run } = await runOver('a.ua', 'b.ua', 'hand.ua', 'new.ua')
    expect(sentMessages()).toBe(2)
    expect((await outlets.all()).map(({ domain, keptRuns, addedByRun }) => [domain, keptRuns, addedByRun])).toEqual([
      ['a.ua', 3, expect.any(String)],
      ['b.ua', 2, run.id],
      ['hand.ua', 1, undefined]
    ])

    expect(await clear(run.id)).toMatchObject({
      outcome: ClearOutcome.Cleared,
      wasNewest: true,
      messages: 2,
      erased: { posts: 1, newsItems: 4, candidates: 4, outlets: { removed: ['b.ua'], staying: [] } },
      left: []
    })

    expect(deletedMessages()).toHaveLength(2)
    expect(await wholeStore(db(), [CollectionName.FeedStates])).toEqual(before)
    expect(await placesHolding(db(), run.id)).toEqual([])
    expect(await clear(run.id)).toEqual({ outcome: ClearOutcome.NotFound, runId: run.id })
  })

  // A new collection, or a new field of one, that a run writes its id to fails here until RUN_ID_FIELD names it
  it('clears every place a run writes its id to', async () => {
    await earlierRuns()
    const { run } = await runOver('b.ua')

    expect(await placesHolding(db(), run.id)).toEqual(
      Object.entries(RUN_ID_FIELD)
        .flatMap(([collection, field]) => (field === undefined ? [] : [`${collection}.${field}`]))
        .sort()
    )
    expect((await db().collections()).map(({ collectionName }) => collectionName).sort()).toEqual(
      Object.values(CollectionName).sort()
    )
    expect(await data.placesOf(run.id)).toHaveLength(5)
  })

  it('searches the same window again after the newest run is cleared, and takes the same news', async () => {
    await earlierRuns()
    const { run } = await runOver('a.ua')
    const again = news
    await clear(run.id)

    now += HOUR
    news = again
    queueSelection(1)
    model.reply(languageOk)
    const next = await runner.start(RunTrigger.Scheduled)

    expect(next?.run).toMatchObject({ timeWindow: { from: run.timeWindow.from }, counts: { found: 1, taken: 1 } })
    expect(next?.post.outcome).toBe(PublishOutcome.Published)
  })

  it('deletes only its own data of a run that is not the newest, and counts the outlets from the runs left', async () => {
    const [first, second] = await earlierRuns()
    const newest = await runOver('a.ua')
    const ofOthers = async (): Promise<unknown> => ({
      items: await db()
        .collection(CollectionName.NewsItems)
        .find({ runId: { $ne: second?.run.id } })
        .toArray(),
      posts: await db()
        .collection(CollectionName.Posts)
        .find({ runId: { $ne: second?.run.id } })
        .toArray(),
      candidates: await db()
        .collection(CollectionName.Candidates)
        .find({ runId: { $ne: second?.run.id } })
        .toArray(),
      runs: await db()
        .collection(CollectionName.SearchRuns)
        .find({ id: { $ne: second?.run.id } })
        .toArray()
    })
    const before = await ofOthers()

    // a.ua was added by the second run; the first and the third alone would have added it too
    expect(await clear(second?.run.id ?? '')).toMatchObject({
      outcome: ClearOutcome.Cleared,
      wasNewest: false,
      erased: { outlets: { removed: [], staying: ['a.ua'] } },
      left: []
    })

    expect(await ofOthers()).toEqual(before)
    const [a] = await outlets.all()
    expect(a).toMatchObject({ domain: 'a.ua', keptRuns: 2 })
    expect(a).not.toHaveProperty('addedByRun')
    expect((await runs.lastSuccessful())?.id).toBe(newest.run.id)
    expect(await runs.findById(first?.run.id ?? '')).toBeDefined()
  })

  it('leaves an outlet an administrator switched since, without the id of the run', async () => {
    const [, second] = await earlierRuns()
    await new OutletSwitch(outlets).switchTo('a.ua', false)
    await new OutletSwitch(outlets).switchTo('a.ua', true)

    expect(await clear(second?.run.id ?? '')).toMatchObject({ erased: { outlets: { staying: ['a.ua'] } }, left: [] })
    expect((await outlets.all())[0]).toMatchObject({ domain: 'a.ua', state: 'active', keptRuns: 1 })
  })

  it('leaves the whole store when the transaction fails at its last write, and clears the next time', async () => {
    await earlierRuns()
    const before = await wholeStore(db(), [CollectionName.FeedStates])
    const { run } = await runOver('b.ua')
    await new OutletSwitch(outlets).switchTo('b.ua', false)
    const after = await wholeStore(db())
    // The outlet stays and loses the id of the run as the last write of the transaction, which this validator refuses
    await db().command({ collMod: CollectionName.Outlets, validator: { addedByRun: { $exists: true } } })
    try {
      await expect(clear(run.id)).rejects.toBeInstanceOf(StoreFailed)
    } finally {
      await db().command({ collMod: CollectionName.Outlets, validator: {} })
    }
    expect(deletedMessages()).toHaveLength(2)
    expect(await wholeStore(db())).toEqual(after)

    for (let message = 0; message < 2; message++) {
      stub.failNext(TelegramMethod.DeleteMessage, {
        error_code: 400,
        description: 'Bad Request: message to delete not found'
      })
    }
    expect(await runner.clear(ADMINISTRATOR, run.id)).toMatchObject({ outcome: ClearOutcome.Cleared, left: [] })
    expect(await wholeStore(db(), [CollectionName.FeedStates, CollectionName.Outlets])).toEqual(
      Object.fromEntries(Object.entries(before).filter(([collection]) => collection !== CollectionName.Outlets))
    )
  })

  it('leaves the whole store when a message cannot be deleted, and clears the next time', async () => {
    await earlierRuns()
    const before = await wholeStore(db(), [CollectionName.FeedStates])
    const { run } = await runOver('b.ua')
    const after = await wholeStore(db())
    stub.failNext(TelegramMethod.DeleteMessage, {
      error_code: 400,
      description: "Bad Request: message can't be deleted"
    })

    expect(await clear(run.id)).toMatchObject({
      outcome: ClearOutcome.MessagesLeft,
      failures: [{ channel: { address: '@one' } }]
    })
    expect(await wholeStore(db())).toEqual(after)

    expect(await runner.clear(ADMINISTRATOR, run.id)).toMatchObject({ outcome: ClearOutcome.Cleared })
    expect(await wholeStore(db(), [CollectionName.FeedStates])).toEqual(before)
  })

  it('clears a failed run, with its candidates and no message', async () => {
    await earlierRuns()
    const before = await wholeStore(db(), [CollectionName.FeedStates])
    now += HOUR
    news = [newsOf('x', 'a.ua'), newsOf('y', 'd.ua')]
    model.reply({ failure: new LanguageModelFailed('the model is overloaded') })
    const failed = await runner.start(RunTrigger.Scheduled)
    await runner.idle()
    const run = failed?.run
    expect(run?.outcome).toBe(RunOutcome.Failed)

    expect(await clear(run?.id ?? '')).toMatchObject({
      outcome: ClearOutcome.Cleared,
      messages: 0,
      erased: { posts: 0, newsItems: 0, candidates: 2 },
      left: []
    })
    expect(deletedMessages()).toEqual([])
    expect(await wholeStore(db(), [CollectionName.FeedStates])).toEqual(before)
  })

  it('clears a run whose post was rejected, with no message', async () => {
    await earlierRuns()
    const before = await wholeStore(db(), [CollectionName.FeedStates])
    now += HOUR
    news = [newsOf('x', 'a.ua'), newsOf('y', 'd.ua')]
    queueSelection(2)
    model.reply({ failure: new LanguageModelFailed('the model is overloaded') })
    const rejected = await runner.start(RunTrigger.Scheduled)
    await runner.idle()
    expect(rejected?.post).toMatchObject({ outcome: PublishOutcome.Rejected, post: { state: PostState.Rejected } })

    expect(await clear(rejected?.run.id ?? '')).toMatchObject({
      outcome: ClearOutcome.Cleared,
      messages: 0,
      erased: { posts: 1, newsItems: 2, candidates: 2 },
      left: []
    })
    expect(deletedMessages()).toEqual([])
    expect(await wholeStore(db(), [CollectionName.FeedStates])).toEqual(before)
  })

  it('reads the outlets again when an administrator changes one meanwhile, so the changed one stays', async () => {
    const [, second] = await earlierRuns()
    const runId = second?.run.id ?? ''
    const administrator = db().client.startSession()
    administrator.startTransaction()
    await db()
      .collection(CollectionName.Outlets)
      .updateOne({ domain: 'a.ua' }, { $set: { switchedByHand: true } }, { session: administrator })
    let asked = 0
    const erasing = data.erase(runId, (stored) => {
      asked += 1
      return outletsWithoutRun(runId, stored, [], OUTLET_SETTINGS)
    })
    while (asked < 2) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await administrator.commitTransaction()
    await administrator.endSession()

    expect((await erasing).outlets).toMatchObject({ removed: [], staying: ['a.ua'] })
    expect((await outlets.all()).map(({ domain }) => domain)).toEqual(['a.ua', 'hand.ua'])
  })

  it('throws StoreFailed when the store cannot be reached', async () => {
    const closed = new MongoRunDataRepository(db().client.db('unreachable'))
    jest.spyOn(db().client, 'withSession').mockRejectedValueOnce(new Error('down'))
    await expect(closed.erase('run-1', () => ({ removed: [], staying: [], counted: [] }))).rejects.toBeInstanceOf(
      StoreFailed
    )
  })
})
