import { DeduplicateEvents } from '../../../../src/application/deduplication/deduplicate-events'
import { DropKnownLinks } from '../../../../src/application/deduplication/drop-known-links'
import { SearchFailed } from '../../../../src/application/errors/search-failed'
import type { Clock } from '../../../../src/application/ports/clock'
import type { NewsSearcher } from '../../../../src/application/ports/news-searcher'
import { FindOutlets } from '../../../../src/application/outlets/find-outlets'
import { MemoryOutlets } from '../../../support/fakes/memory-outlets'
import { RecordCandidates } from '../../../../src/application/search/record-candidates'
import { RunSearch } from '../../../../src/application/search/run-search'
import type { SearchSources } from '../../../../src/application/search/search-sources'
import { CandidateFate } from '../../../../src/domain/candidate-fate'
import { SelectNews } from '../../../../src/application/selection/select-news'
import type { NewsCandidate } from '../../../../src/domain/news-candidate'
import { RunOutcome } from '../../../../src/domain/run-outcome'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import type { FixedItemsOfRun } from '../../../../src/domain/fixed-item'
import type { SearchCriteria } from '../../../../src/domain/search-criteria'
import type { TimeWindow } from '../../../../src/domain/time-window'
import { MongoCandidateRepository } from '../../../../src/infrastructure/mongodb/mongo-candidate-repository'
import { MongoNewsItemRepository } from '../../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoSearchRunRepository } from '../../../../src/infrastructure/mongodb/mongo-search-run-repository'
import { aFilledFixedItem } from '../../../support/builders/fixed-item'
import { aCandidate } from '../../../support/builders/selected-candidate'
import { aSource, sourcesOf } from '../../../support/builders/source'
import { MemorySourceSwitches } from '../../../support/fakes/memory-source-switches'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { useTestDatabase } from '../../support/test-database'
import { GeminiLanguageModel } from '../../../../src/infrastructure/gemini/gemini-language-model'
import { createGeminiStub, GeminiRoute, geminiAnswer } from '../../../support/stubs/replay-stub'

class FakeSearcher implements NewsSearcher {
  readonly queries: { query: string; window: TimeWindow }[] = []
  failure: Error | undefined
  constructor(private readonly byQuery: (query: string) => NewsCandidate[]) {}
  search(query: string, window: TimeWindow): Promise<NewsCandidate[]> {
    this.queries.push({ query, window })
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(this.byQuery(query))
  }
}

class ControlledClock implements Clock {
  constructor(public time: Date) {}
  now(): Date {
    return this.time
  }
}

/** Criteria of `count` placements, each with `queriesEach` queries: `запит0`, then `запит0.1` and on. */
const placementsOf = (count: number, queriesEach = 1): SearchCriteria => ({
  scope: 'Лише новини про Україну.',
  include: Array.from({ length: count }, (_unused, index) => ({
    topicId: `topic${String(index)}`,
    words: [`слово${String(index)}`],
    queries: Array.from({ length: queriesEach }, (_none, query) =>
      query === 0 ? `запит${String(index)}` : `запит${String(index)}.${String(query)}`
    )
  })),
  exclude: []
})

describe('a search run', () => {
  const db = useTestDatabase()
  let runs: MongoSearchRunRepository
  let items: MongoNewsItemRepository
  let candidates: MongoCandidateRepository
  let model: FakeLanguageModel
  let clock: ControlledClock
  let counter: number

  beforeAll(async () => {
    runs = new MongoSearchRunRepository(db())
    items = new MongoNewsItemRepository(db())
    await runs.ensureIndexes()
    candidates = new MongoCandidateRepository(db())
    await items.ensureIndexes()
    await candidates.ensureIndexes()
  })

  beforeEach(() => {
    model = new FakeLanguageModel()
    clock = new ControlledClock(new Date('2026-12-01T05:00:00Z'))
    counter = 0
  })

  const runSearchOf = (
    searcher: NewsSearcher,
    criteria: SearchCriteria = placementsOf(2),
    sources: Pick<SearchSources, 'forRun'> = sourcesOf([aSource(searcher)]),
    findOutlets?: FindOutlets,
    fixed?: FixedItemsOfRun,
    searches = 0
  ): RunSearch =>
    new RunSearch({
      ...(fixed === undefined
        ? {}
        : { fixedItems: { searchesOn: () => searches, fill: () => Promise.resolve(fixed) } }),
      sources,
      selectNews: new SelectNews(model, { warn: () => undefined }),
      dropKnownLinks: new DropKnownLinks(items),
      deduplicateEvents: new DeduplicateEvents(model, items, { warn: () => undefined }),
      items,
      runs,
      clock,
      ids: { next: () => `id-${String(++counter)}` },
      criteria,
      lookBackHours: 24,
      recordCandidates: new RecordCandidates({
        store: candidates,
        clock,
        log: { info: () => undefined, warn: () => undefined },
        recording: true,
        cleanupDays: undefined
      }),
      ...(findOutlets !== undefined && { findOutlets })
    })

  const keepAll = (refs: readonly string[]): { answer: unknown } => ({
    answer: {
      items: refs.map((ref) => ({
        ref,
        verdict: 'keep',
        topicId: 'topic0',
        partId: null,
        importance: 4,
        excludedGroup: null
      }))
    }
  })
  const eachItsOwnEvent = (refs: readonly string[]): { answer: unknown } => ({
    answer: { events: refs.map((ref) => ({ refs: [ref], storedRef: null })) }
  })

  it('stores the news and records a successful run with its window and counts', async () => {
    const searcher = new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'a' : 'b')])
    model.reply(keepAll(['c1', 'c2']), eachItsOwnEvent(['n1', 'n2']))

    const run = await runSearchOf(searcher).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({
      outcome: RunOutcome.Succeeded,
      counts: { found: 2, taken: 2 },
      timeWindow: { from: new Date('2026-11-30T05:00:00Z'), to: new Date('2026-12-01T05:00:00Z') }
    })
    expect(searcher.queries.map(({ query }) => query)).toEqual(['запит0', 'запит1'])
    expect(await runs.findById(run.id)).toEqual(run)
    expect((await items.ofRun(run.id)).map(({ link }) => link).sort()).toEqual([
      'https://example.com/news/a',
      'https://example.com/news/b'
    ])
  })

  it('fills the fixed items, records them on the run, and gives the selection the subject of each filled one (task 8.6)', async () => {
    const fixed: FixedItemsOfRun = {
      filled: [aFilledFixedItem()],
      failed: [{ itemId: 'weather', reason: 'the API answered with status 503' }]
    }
    const searcher = new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'a' : 'b')])
    model.reply(keepAll(['c1', 'c2']), eachItsOwnEvent(['n1', 'n2']))

    const run = await runSearchOf(searcher, placementsOf(2), undefined, undefined, fixed).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({ fixedItems: [aFilledFixedItem()], failedFixedItems: fixed.failed })
    expect(await runs.findById(run.id)).toEqual(run)
    const selection = JSON.parse(String(model.requests[0]?.input)) as { excludingGroups: unknown }
    expect(selection.excludingGroups).toEqual([{ group: 'fixed:nbu-rates', words: ['офіційний курс гривні НБУ'] }])
  })

  it('counts each search of a fixed item in the run’s budget, and leaves the result it was filled from out of the news (task 8.7)', async () => {
    const searcher = new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'a' : 'b')])
    const sources = sourcesOf([aSource(searcher)])
    const forRun = jest.spyOn(sources, 'forRun')
    const fixed: FixedItemsOfRun = { filled: [aFilledFixedItem({ link: 'https://example.com/news/a/' })], failed: [] }
    model.reply(keepAll(['c1']), eachItsOwnEvent(['n1']))

    const run = await runSearchOf(searcher, placementsOf(2), sources, undefined, fixed, 1).run(RunTrigger.Scheduled)

    expect(forRun).toHaveBeenCalledWith(3)
    expect(run).toMatchObject({ outcome: RunOutcome.Succeeded, counts: { found: 1, taken: 1 } })
    expect((await items.ofRun(run.id)).map(({ link }) => link)).toEqual(['https://example.com/news/b'])
  })

  it('records the fixed items of a run that fails', async () => {
    const failing = new FakeSearcher(() => [])
    failing.failure = new SearchFailed('the service is down')

    const run = await runSearchOf(failing, placementsOf(2), undefined, undefined, {
      filled: [],
      failed: [{ itemId: 'x', reason: 'r' }]
    }).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({ outcome: RunOutcome.Failed, failedFixedItems: [{ itemId: 'x', reason: 'r' }] })
    expect(run).not.toHaveProperty('fixedItems')
  })

  it('adds the outlets of the news it kept from the candidates it recorded (task 8.5)', async () => {
    const outlets = new MemoryOutlets()
    const notices: string[][] = []
    const findOutlets = new FindOutlets({
      candidates,
      outlets,
      feeds: { search: () => Promise.resolve({ feedMissing: 'none' as const, feedSearchedAt: new Date() }) },
      notice: {
        outletsAdded: (added) => {
          notices.push(added.map(({ domain }) => domain))
          return Promise.resolve()
        }
      },
      clock,
      log: { info: () => undefined, warn: () => undefined },
      settings: { minKeptRuns: 1, maxAdded: 30, findFeeds: true, neverAdd: [] },
      blocked: []
    })
    model.reply(keepAll(['c1', 'c2']), eachItsOwnEvent(['n1', 'n2']))

    await runSearchOf(
      new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'a' : 'b')]),
      placementsOf(2),
      undefined,
      findOutlets
    ).run(RunTrigger.Scheduled)

    expect(notices).toEqual([['example.com']])
    expect((await outlets.all()).map(({ domain, keptRuns, topics }) => [domain, keptRuns, topics])).toEqual([
      ['example.com', 1, ['topic0']]
    ])
  })

  it('records an empty run with no call of the model', async () => {
    const run = await runSearchOf(new FakeSearcher(() => [])).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({ outcome: RunOutcome.Succeeded, counts: { found: 0, taken: 0 } })
    expect(model.requests).toHaveLength(0)
    expect(await runs.lastSuccessful()).toEqual(run)
  })

  it('records a failed search and leaves the last window in place, so the next run covers the missed span', async () => {
    const first = await runSearchOf(new FakeSearcher(() => [])).run(RunTrigger.Scheduled)
    clock.time = new Date('2026-12-01T14:00:00Z')
    const failing = new FakeSearcher(() => [])
    failing.failure = new SearchFailed('the service is down')

    const failed = await runSearchOf(failing).run(RunTrigger.Scheduled)

    expect(failed).toMatchObject({
      outcome: RunOutcome.Failed,
      error: expect.stringContaining('the service is down') as string
    })
    expect(await runs.findById(failed.id)).toEqual(failed)
    expect(await runs.lastSuccessful()).toEqual(first)

    clock.time = new Date('2026-12-02T05:00:00Z')
    const next = await runSearchOf(new FakeSearcher(() => [])).run(RunTrigger.Scheduled)
    expect(next.timeWindow).toEqual({ from: first.timeWindow.to, to: new Date('2026-12-02T05:00:00Z') })
  })

  it('takes nothing the store already has by link, and fails a run whose model answer is malformed', async () => {
    const same = new FakeSearcher(() => [aCandidate('same')])
    model.reply(keepAll(['c1']), eachItsOwnEvent(['n1']))
    const first = await runSearchOf(same, placementsOf(1)).run(RunTrigger.Scheduled)
    expect(first.counts).toEqual({ found: 1, taken: 1 })

    const second = await runSearchOf(same, placementsOf(1)).run(RunTrigger.Scheduled)
    expect(second).toMatchObject({ outcome: RunOutcome.Succeeded, counts: { found: 1, taken: 0 } })

    model.reply({ answer: { items: [] } })
    const other = new FakeSearcher(() => [aCandidate('other')])
    const broken = await runSearchOf(other, placementsOf(1)).run(RunTrigger.Scheduled)
    expect(broken).toMatchObject({ outcome: RunOutcome.Failed, counts: { found: 1, taken: 0 } })
  })

  describe('the candidates it records', () => {
    const fatesOf = async (runId: string): Promise<unknown[]> =>
      (await candidates.ofRun(runId)).map(({ link, searchTopic, fate }) => ({
        name: link.split('/').pop(),
        topic: searchTopic.topicId,
        fate
      }))

    it('records every candidate with the search topic that found it and what became of it', async () => {
      const searcher = new FakeSearcher((query) =>
        query.startsWith('запит0')
          ? [aCandidate('a'), aCandidate('b')]
          : [aCandidate('b'), aCandidate('c'), aCandidate('d'), aCandidate('e')]
      )
      const criteria = { ...placementsOf(2), exclude: [{ group: 'crime', words: ['злочин'] }] }
      const verdict = (ref: string, importance: number | null, rest: object = {}): object => ({
        ref,
        verdict: 'keep',
        topicId: 'topic1',
        partId: null,
        importance,
        excludedGroup: null,
        ...rest
      })
      model.reply(
        {
          answer: {
            items: [
              verdict('c1', 4),
              verdict('c2', 3),
              verdict('c3', null, { verdict: 'excluded', topicId: null, excludedGroup: 'crime' }),
              verdict('c4', null, { verdict: 'out_of_scope', topicId: null }),
              verdict('c5', 2)
            ]
          }
        },
        {
          answer: {
            events: [
              { refs: ['n1', 'n2'], storedRef: null },
              { refs: ['n3'], storedRef: null }
            ]
          }
        }
      )

      const run = await runSearchOf(searcher, criteria).run(RunTrigger.Manual)

      expect(run.counts).toEqual({ found: 6, taken: 2 })
      expect(await fatesOf(run.id)).toEqual([
        { name: 'a', topic: 'topic0', fate: CandidateFate.Taken },
        { name: 'b', topic: 'topic0', fate: CandidateFate.SameEvent },
        { name: 'b', topic: 'topic1', fate: CandidateFate.SameLink },
        { name: 'c', topic: 'topic1', fate: CandidateFate.Excluded },
        { name: 'd', topic: 'topic1', fate: CandidateFate.OutOfScope },
        { name: 'e', topic: 'topic1', fate: CandidateFate.Taken }
      ])
      expect((await candidates.ofRun(run.id))[0]).toMatchObject({
        placement: { topicId: 'topic1' },
        importance: 4,
        recordedAt: clock.now()
      })
      expect(await db().collection('news_items').countDocuments()).toBe(2)
    })

    it('records the fate each candidate reached when the run fails', async () => {
      model.reply(keepAll(['c1']), { failure: new Error('the model is down') })

      const run = await runSearchOf(new FakeSearcher(() => [aCandidate('kept')]), placementsOf(1)).run(
        RunTrigger.Scheduled
      )

      expect(run.outcome).toBe(RunOutcome.Failed)
      expect(await fatesOf(run.id)).toEqual([{ name: 'kept', topic: 'topic0', fate: CandidateFate.Kept }])
    })
  })

  describe('with several sources (task 8.1)', () => {
    it('asks every enabled source, takes a link once with every source that found it, and goes on when one fails', async () => {
      const tavily = new FakeSearcher((query) => (query.startsWith('запит0') ? [aCandidate('a'), aCandidate('b')] : []))
      const rss = new FakeSearcher((query) => (query.startsWith('запит0') ? [aCandidate('b'), aCandidate('c')] : []))
      const off = new FakeSearcher(() => [aCandidate('z')])
      const failing = new FakeSearcher(() => [])
      failing.failure = new SearchFailed('the feed is down')
      const sources = sourcesOf([
        aSource(tavily, 'tavily'),
        aSource(rss, 'rss'),
        aSource(off, 'off', { enabled: false }),
        aSource(failing, 'broken')
      ])
      model.reply(keepAll(['c1', 'c2', 'c3']), eachItsOwnEvent(['n1', 'n2', 'n3']))

      const run = await runSearchOf(tavily, placementsOf(2), sources).run(RunTrigger.Manual)

      expect(run).toMatchObject({
        outcome: RunOutcome.Succeeded,
        counts: { found: 3, taken: 3 },
        failedSources: [{ sourceId: 'broken', reason: 'the feed is down' }]
      })
      expect(await runs.findById(run.id)).toEqual(run)
      expect(off.queries).toHaveLength(0)
      expect(failing.queries).toHaveLength(1)
      expect(tavily.queries).toHaveLength(2)
      const foundBy = (records: readonly { link: string; foundBy?: readonly string[] }[]): unknown[] =>
        records.map(({ link, foundBy: ids }) => [link.split('/').pop(), ids])
      expect(foundBy(await candidates.ofRun(run.id))).toEqual([
        ['a', ['tavily']],
        ['b', ['tavily', 'rss']],
        ['c', ['rss']]
      ])
      expect(foundBy(await items.ofRun(run.id))).toEqual([
        ['a', ['tavily']],
        ['b', ['tavily', 'rss']],
        ['c', ['rss']]
      ])
    })

    it('fails, asking no source, when the switches of the sources cannot be read', async () => {
      const searcher = new FakeSearcher(() => [aCandidate('a')])
      const switches = new MemorySourceSwitches()
      switches.down = true

      const run = await runSearchOf(searcher, placementsOf(1), sourcesOf([aSource(searcher)], { switches })).run(
        RunTrigger.Scheduled
      )

      expect(run).toMatchObject({ outcome: RunOutcome.Failed, error: 'the store is down' })
      expect(run).not.toHaveProperty('failedSources')
      expect(searcher.queries).toHaveLength(0)
    })

    it('fails when every enabled source fails, and records each', async () => {
      const down = new FakeSearcher(() => [])
      down.failure = new SearchFailed('the service is down')
      const sources = sourcesOf([aSource(down, 'tavily'), aSource(down, 'rss')])

      const run = await runSearchOf(down, placementsOf(1), sources).run(RunTrigger.Scheduled)

      expect(run).toMatchObject({
        outcome: RunOutcome.Failed,
        error:
          'the news search failed: every enabled source failed: tavily: the service is down; rss: the service is down'
      })
      expect(await runs.findById(run.id)).toMatchObject({
        failedSources: [{ sourceId: 'tavily' }, { sourceId: 'rss' }]
      })
    })
  })

  it('records a failure that is no Error by its text', async () => {
    const searcher = new FakeSearcher(() => [])
    searcher.failure = 'the line is cut' as unknown as Error

    const run = await runSearchOf(searcher).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({
      outcome: RunOutcome.Failed,
      error: 'the news search failed: every enabled source failed: tavily: the line is cut',
      failedSources: [{ sourceId: 'tavily', reason: 'the line is cut' }]
    })
    const cut = 'the store is cut' as unknown as Error
    const sources = { forRun: () => Promise.reject(cut) }
    const stopped = await runSearchOf(searcher, placementsOf(1), sources).run(RunTrigger.Scheduled)
    expect(stopped).toMatchObject({ outcome: RunOutcome.Failed, error: 'the store is cut' })
  })

  it('searches each query of a placement apart and records what each found under the placement (issue I-9)', async () => {
    const searcher = new FakeSearcher((query) => (query === 'запит0.1' ? [aCandidate('b')] : [aCandidate('a')]))
    model.reply(keepAll(['c1', 'c2']), eachItsOwnEvent(['n1', 'n2']))

    const run = await runSearchOf(searcher, placementsOf(1, 2)).run(RunTrigger.Scheduled)

    expect(searcher.queries.map(({ query }) => query)).toEqual(['запит0', 'запит0.1'])
    expect(run).toMatchObject({ outcome: RunOutcome.Succeeded, counts: { found: 2 } })
    const records = await candidates.ofRun(run.id)
    expect(records.map(({ searchTopic }) => searchTopic)).toEqual([{ topicId: 'topic0' }, { topicId: 'topic0' }])
  })

  it('fails at its start, before any search, when the criteria have more queries than the searches a run of its source', async () => {
    const searcher = new FakeSearcher(() => [])

    const run = await runSearchOf(searcher, placementsOf(7, 2)).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({
      outcome: RunOutcome.Failed,
      error: expect.stringContaining('more than the 12 it may make') as string
    })
    expect(searcher.queries).toHaveLength(0)
  })

  describe('when no language model is available (I-35)', () => {
    const gemini = createGeminiStub()
    const overloaded = { status: 503, body: { error: { code: 503, status: 'UNAVAILABLE' } } }
    const MINUTE_MS = 60_000
    let waits: number[]
    const log = { warn: jest.fn() }

    beforeAll(async () => {
      await gemini.start()
    })

    afterAll(async () => {
      await gemini.stop()
    })

    beforeEach(() => {
      gemini.clearRequests()
      waits = []
      log.warn.mockClear()
    })

    /** A run whose model is the Gemini stub, two tries a request; each later try moves the clock by its wait. */
    const runSearchWithGemini = (searcher: NewsSearcher): RunSearch => {
      const geminiModel = new GeminiLanguageModel({
        apiKey: 'k',
        apiUrl: gemini.url,
        model: 'm',
        maxTries: 2,
        sleep: () => Promise.resolve()
      })
      return new RunSearch({
        sources: sourcesOf([aSource(searcher)]),
        selectNews: new SelectNews(geminiModel, { warn: () => undefined }),
        dropKnownLinks: new DropKnownLinks(items),
        deduplicateEvents: new DeduplicateEvents(geminiModel, items, { warn: () => undefined }),
        items,
        runs,
        clock,
        ids: { next: () => `id-${String(++counter)}` },
        criteria: placementsOf(2),
        lookBackHours: 24,
        recordCandidates: new RecordCandidates({
          store: candidates,
          clock,
          log: { info: () => undefined, warn: () => undefined },
          recording: true,
          cleanupDays: undefined
        }),
        modelLaterTries: {
          waitsMs: [10 * MINUTE_MS, 15 * MINUTE_MS],
          sleep: (ms) => {
            waits.push(ms)
            clock.time = new Date(clock.time.getTime() + ms)
            return Promise.resolve()
          },
          nextRunAfter: () => new Date('2026-12-01T08:00:00Z')
        },
        log
      })
    }
    const queue = (...replies: Parameters<typeof gemini.queueReply>[1][]): void => {
      for (const reply of replies) {
        gemini.queueReply(GeminiRoute.GenerateContent, reply)
      }
    }

    it('keeps its candidates, tries the selection again 10 minutes later, and succeeds when Gemini answers then', async () => {
      const searcher = new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'c' : 'd')])
      queue(
        overloaded,
        overloaded,
        geminiAnswer(keepAll(['c1', 'c2']).answer),
        geminiAnswer(eachItsOwnEvent(['n1', 'n2']).answer)
      )

      const run = await runSearchWithGemini(searcher).run(RunTrigger.Scheduled)

      expect(run).toMatchObject({ outcome: RunOutcome.Succeeded, counts: { found: 2, taken: 2 } })
      expect(waits).toEqual([10 * MINUTE_MS])
      // The sources are asked once: the later try uses the candidates the run already found
      expect(searcher.queries).toHaveLength(2)
      expect(gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(4)
      expect(log.warn).toHaveBeenCalledWith(
        expect.objectContaining({ runId: run.id, stage: 'selection', waitMinutes: 10, laterTry: 1 }),
        'no language model is available, the stage is tried again later'
      )
      expect(await items.ofRun(run.id)).toHaveLength(2)
    })

    it('fails, saying how many later tries it made, when Gemini still answers 503 after the last wait', async () => {
      const searcher = new FakeSearcher((query) => [aCandidate(query.startsWith('запит0') ? 'e' : 'f')])
      queue(...Array.from({ length: 6 }, () => overloaded))

      const run = await runSearchWithGemini(searcher).run(RunTrigger.Scheduled)

      expect(run).toMatchObject({
        outcome: RunOutcome.Failed,
        error: 'the language model failed: Gemini answered with status 503, tries made: 2, later tries made: 2'
      })
      expect(waits).toEqual([10 * MINUTE_MS, 15 * MINUTE_MS])
      expect(gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(6)
      expect(await candidates.ofRun(run.id)).toHaveLength(2)
    })
  })
})
