import { DeduplicateEvents } from '../../../../src/application/deduplication/deduplicate-events'
import { DropKnownLinks } from '../../../../src/application/deduplication/drop-known-links'
import { SearchFailed } from '../../../../src/application/errors/search-failed'
import type { Clock } from '../../../../src/application/ports/clock'
import type { NewsSearcher } from '../../../../src/application/ports/news-searcher'
import { RunSearch } from '../../../../src/application/search/run-search'
import { SelectNews } from '../../../../src/application/selection/select-news'
import type { NewsCandidate } from '../../../../src/domain/news-candidate'
import { RunOutcome } from '../../../../src/domain/run-outcome'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import type { SearchCriteria } from '../../../../src/domain/search-criteria'
import type { TimeWindow } from '../../../../src/domain/time-window'
import { MongoNewsItemRepository } from '../../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoSearchRunRepository } from '../../../../src/infrastructure/mongodb/mongo-search-run-repository'
import { aCandidate } from '../../../support/builders/selected-candidate'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { useTestDatabase } from '../../support/test-database'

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

const placementsOf = (count: number): SearchCriteria => ({
  scope: 'Лише новини про Україну.',
  include: Array.from({ length: count }, (_unused, index) => ({
    topicId: `topic${String(index)}`,
    words: [`слово${String(index)}`]
  })),
  exclude: []
})

describe('a search run', () => {
  const db = useTestDatabase()
  let runs: MongoSearchRunRepository
  let items: MongoNewsItemRepository
  let model: FakeLanguageModel
  let clock: ControlledClock
  let counter: number

  beforeAll(async () => {
    runs = new MongoSearchRunRepository(db())
    items = new MongoNewsItemRepository(db())
    await runs.ensureIndexes()
    await items.ensureIndexes()
  })

  beforeEach(() => {
    model = new FakeLanguageModel()
    clock = new ControlledClock(new Date('2026-12-01T05:00:00Z'))
    counter = 0
  })

  const runSearchOf = (searcher: NewsSearcher, criteria: SearchCriteria = placementsOf(2)): RunSearch =>
    new RunSearch({
      searcher,
      selectNews: new SelectNews(model),
      dropKnownLinks: new DropKnownLinks(items),
      deduplicateEvents: new DeduplicateEvents(model, items),
      items,
      runs,
      clock,
      ids: { next: () => `id-${String(++counter)}` },
      criteria,
      lookBackHours: 24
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
    answer: { events: refs.map((ref) => ({ refs: [ref], storedId: null })) }
  })

  it('stores the news and records a successful run with its window and counts', async () => {
    const searcher = new FakeSearcher((query) => [aCandidate(query.includes('слово0') ? 'a' : 'b')])
    model.reply(keepAll(['c1', 'c2']), eachItsOwnEvent(['n1', 'n2']))

    const run = await runSearchOf(searcher).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({
      outcome: RunOutcome.Succeeded,
      counts: { found: 2, taken: 2 },
      timeWindow: { from: new Date('2026-11-30T05:00:00Z'), to: new Date('2026-12-01T05:00:00Z') }
    })
    expect(searcher.queries.map(({ query }) => query)).toEqual(['Україна: слово0', 'Україна: слово1'])
    expect(await runs.findById(run.id)).toEqual(run)
    expect((await items.ofRun(run.id)).map(({ link }) => link).sort()).toEqual([
      'https://example.com/news/a',
      'https://example.com/news/b'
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

  it('records a failure that is no Error by its text', async () => {
    const searcher = new FakeSearcher(() => [])
    searcher.failure = 'the line is cut' as unknown as Error

    const run = await runSearchOf(searcher).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({ outcome: RunOutcome.Failed, error: 'the line is cut' })
  })

  it('fails at its start, before any search, when the criteria have more than 12 placements', async () => {
    const searcher = new FakeSearcher(() => [])

    const run = await runSearchOf(searcher, placementsOf(13)).run(RunTrigger.Scheduled)

    expect(run).toMatchObject({ outcome: RunOutcome.Failed, error: expect.stringContaining('12') as string })
    expect(searcher.queries).toHaveLength(0)
  })
})
