import { SearchFailed } from '../../../../src/application/errors/search-failed'
import type { NewsSearcher } from '../../../../src/application/ports/news-searcher'
import { SearchSources, SourceSwitchOutcome } from '../../../../src/application/search/search-sources'
import type { FoundNews } from '../../../../src/domain/news-candidate'
import { SourceStateOrigin } from '../../../../src/domain/news-source'
import type { TimeWindow } from '../../../../src/domain/time-window'
import { aFeedsSource, aSource } from '../../../support/builders/source'
import { MemorySourceSwitches } from '../../../support/fakes/memory-source-switches'

const WINDOW: TimeWindow = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }

const found = (name: string): FoundNews => ({
  title: `Новина ${name}`,
  link: `https://example.com/news/${name}`,
  source: 'example.com',
  summary: `Коротко про ${name}.`,
  publishedAt: new Date('2026-12-01T09:00:00Z')
})

/** A searcher that answers each query with the names given, or fails with `failure` from the query `failsFrom` (counted from 1). */
class FakeSearcher implements NewsSearcher {
  readonly queries: string[] = []
  readonly terms: (readonly string[])[] = []
  constructor(
    private readonly names: readonly string[],
    private readonly failure?: Error,
    private readonly failsFrom = 1
  ) {}
  search(query: string, _window: TimeWindow, terms: readonly string[]): Promise<FoundNews[]> {
    this.queries.push(query)
    this.terms.push(terms)
    if (this.failure !== undefined && this.queries.length >= this.failsFrom) {
      return Promise.reject(this.failure)
    }
    return Promise.resolve(this.names.map(found))
  }
}

describe('the sources of the news search', () => {
  let switches: MemorySourceSwitches
  const warnings: object[] = []
  const notes: object[] = []
  const sourcesWith = (...sources: Parameters<typeof aSource>[]): SearchSources =>
    new SearchSources({
      sources: sources.map((args) => aSource(...args)),
      blocked: [],
      switches,
      log: { info: (fields) => notes.push(fields), warn: (fields) => warnings.push(fields) }
    })

  beforeEach(() => {
    switches = new MemorySourceSwitches()
    warnings.length = 0
    notes.length = 0
  })

  describe('in a run', () => {
    it('asks every enabled source each query and merges their answers, one candidate for a link with every source that found it', async () => {
      const tavily = new FakeSearcher(['a', 'b'])
      const rss = new FakeSearcher(['b', 'c'])
      const off = new FakeSearcher(['d'])
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss'], [off, 'off', { enabled: false }]).forRun(1)

      const candidates = await run.search('Україна: НБУ', WINDOW)

      expect(candidates.map(({ link, foundBy }) => [link.split('/').pop(), foundBy])).toEqual([
        ['a', ['tavily']],
        ['b', ['tavily', 'rss']],
        ['c', ['rss']]
      ])
      expect(off.queries).toEqual([])
      expect(run.failures()).toEqual([])
    })

    it("follows an administrator's switch over the file's value", async () => {
      const tavily = new FakeSearcher(['a'])
      const rss = new FakeSearcher(['b'])
      switches.switches.set('tavily', false)
      switches.switches.set('rss', true)
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss', { enabled: false }]).forRun(1)

      expect((await run.search('q', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect(tavily.queries).toEqual([])
    })

    it('keeps at most its share of the cap of candidates from each source and query', async () => {
      const tavily = new FakeSearcher(['a', 'b', 'c', 'd'])
      const run = await sourcesWith([tavily, 'tavily', { maxCandidates: 5 }]).forRun(2)

      expect(await run.search('q', WINDOW)).toHaveLength(2)
      // What the cap cuts is logged (task 8.8)
      expect(notes).toEqual([{ source: 'tavily', query: 'q', cut: 2, share: 2 }])
    })

    it('goes on with the others when a source fails, logs it, and asks it no more in the run', async () => {
      const tavily = new FakeSearcher(['a'], new SearchFailed('Tavily answered with status 500'), 2)
      const rss = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss']).forRun(3)

      expect(await run.search('q1', WINDOW)).toHaveLength(2)
      expect((await run.search('q2', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect((await run.search('q3', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])

      expect(tavily.queries).toEqual(['q1', 'q2'])
      expect(run.failures()).toEqual([{ sourceId: 'tavily', reason: 'Tavily answered with status 500' }])
      expect(warnings).toEqual([
        expect.objectContaining({ source: 'tavily', reason: 'Tavily answered with status 500' })
      ])
    })

    it('fails a query only when every enabled source has failed, naming each', async () => {
      const run = await sourcesWith(
        [new FakeSearcher([], new SearchFailed('the quota is spent')), 'tavily'],
        [new FakeSearcher([], new Error('the feed is down')), 'rss']
      ).forRun(1)

      await expect(run.search('q', WINDOW)).rejects.toThrow(
        new SearchFailed('every enabled source failed: tavily: the quota is spent; rss: the feed is down')
      )
      expect(run.failures().map(({ sourceId }) => sourceId)).toEqual(['tavily', 'rss'])
    })

    it('does not ask a source whose budget of searches is below the queries of the run', async () => {
      const tavily = new FakeSearcher(['a'])
      const rss = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily', { searchesPerRun: 2 }], [rss, 'rss']).forRun(3)

      expect((await run.search('q', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect(tavily.queries).toEqual([])
      expect(run.failures()).toEqual([
        {
          sourceId: 'tavily',
          reason:
            "the run needs 3 searches (the queries of the criteria and the fixed items' own), more than the 2 it may make a run"
        }
      ])
    })

    it('asks the outlets’ feeds, which have no budget of searches, every query of a run of any size, with its terms', async () => {
      const feeds = new FakeSearcher(['a'])
      const run = await new SearchSources({
        sources: [aFeedsSource(feeds)],
        blocked: [],
        switches,
        log: { info: () => undefined, warn: () => undefined }
      }).forRun(40)

      expect((await run.search('q', WINDOW, ['НБУ'])).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect(await run.search('r', WINDOW)).toHaveLength(1)
      expect(feeds.terms).toEqual([['НБУ'], []])
      expect(run.failures()).toEqual([])
    })

    it('asks only the sources a fixed item names, and fails when none of them answers (task 8.7)', async () => {
      const tavily = new FakeSearcher(['a'])
      const google = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily'], [google, 'google-news']).forRun(1)

      expect((await run.search('q', WINDOW, [], ['google-news'])).map(({ foundBy }) => foundBy)).toEqual([
        ['google-news']
      ])
      expect(tavily.queries).toEqual([])
      await expect(run.search('q', WINDOW, [], ['missing'])).rejects.toThrow(
        new SearchFailed('none of the sources missing is enabled and answering')
      )
    })

    it('fails when no source is enabled', async () => {
      const run = await sourcesWith([new FakeSearcher(['a']), 'tavily', { enabled: false }]).forRun(1)
      await expect(run.search('q', WINDOW)).rejects.toThrow(new SearchFailed('no source of the news is enabled'))
    })

    it('fails when the switches cannot be read', async () => {
      switches.down = true
      await expect(sourcesWith([new FakeSearcher([]), 'tavily']).forRun(1)).rejects.toThrow('the store is down')
    })
  })

  describe('switched from the admin bot', () => {
    it('lists each source of the file with its state and where it comes from', async () => {
      switches.switches.set('rss', true)
      expect(
        await sourcesWith([new FakeSearcher([]), 'tavily'], [new FakeSearcher([]), 'rss', { enabled: false }]).states()
      ).toEqual([
        { id: 'tavily', kind: 'tavily', enabled: true, from: SourceStateOrigin.File },
        { id: 'rss', kind: 'tavily', enabled: true, from: SourceStateOrigin.Admin }
      ])
    })

    it("stores a switch over the file's value, even one equal to it, and says when it was already stored", async () => {
      const sources = sourcesWith([new FakeSearcher([]), 'tavily'])

      expect(await sources.switchTo('tavily', true)).toEqual({
        outcome: SourceSwitchOutcome.Changed,
        state: { id: 'tavily', kind: 'tavily', enabled: true, from: SourceStateOrigin.Admin }
      })
      expect(await sources.switchTo('tavily', true)).toMatchObject({ outcome: SourceSwitchOutcome.Unchanged })
      expect(await sources.switchTo('tavily', false)).toMatchObject({
        outcome: SourceSwitchOutcome.Changed,
        state: { enabled: false }
      })
      expect([...switches.switches]).toEqual([['tavily', false]])
    })

    it("brings the file's value back, and says when there was no switch", async () => {
      switches.switches.set('tavily', false)
      const sources = sourcesWith([new FakeSearcher([]), 'tavily'])

      expect(await sources.reset('tavily')).toEqual({
        outcome: SourceSwitchOutcome.Changed,
        state: { id: 'tavily', kind: 'tavily', enabled: true, from: SourceStateOrigin.File }
      })
      expect(await sources.reset('tavily')).toMatchObject({ outcome: SourceSwitchOutcome.Unchanged })
      expect(switches.switches.size).toBe(0)
    })

    it('names the sources of the file for an id it does not know, and stores nothing', async () => {
      const sources = sourcesWith([new FakeSearcher([]), 'tavily'], [new FakeSearcher([]), 'rss'])
      const unknown = { outcome: SourceSwitchOutcome.Unknown, sourceId: 'bing', known: ['tavily', 'rss'] }

      expect(await sources.switchTo('bing', false)).toEqual(unknown)
      expect(await sources.reset('bing')).toEqual(unknown)
      expect(switches.switches.size).toBe(0)
    })
  })
})
