import {
  type KeptHost,
  mergedOutlets,
  mergeKeptOutlets,
  type Outlet,
  outletDomainOf,
  outletsToAdd,
  type OutletsWithoutRun,
  outletsWithoutRun
} from '../../../src/domain/outlet'
import { anOutlet } from '../../support/fakes/memory-outlets'

const SETTINGS = { minKeptRuns: 3, maxAdded: 30, neverAdd: [] }
const kept = (domain: string, runs: number): { domain: string; runs: number; topics: string[] } => ({
  domain,
  runs,
  topics: ['economy']
})

describe('the outlets the runs find', () => {
  it.each([
    ['WWW.Pravda.com.ua', 'pravda.com.ua'],
    ['news.pravda.com.ua', 'pravda.com.ua'],
    ['amp.tck.znaj.ua', 'znaj.ua'],
    ['expert.in.ua', 'expert.in.ua'],
    ['sport.d.ua', 'd.ua'],
    ['odesa.novyny.live', 'novyny.live'],
    ['misto.co.ua', 'misto.co.ua'],
    ['gazeta.blogspot.com', 'gazeta.blogspot.com'],
    ['com.ua', 'com.ua'],
    ['127.0.0.1', '127.0.0.1']
  ])('know the host %s as the outlet %s, by the public suffix list (I-21)', (host, domain) => {
    expect(outletDomainOf(host)).toBe(domain)
  })

  it('never add a domain of the file’s neverAdd (I-21)', () => {
    const settings = { ...SETTINGS, neverAdd: ['ukr.net'] }
    expect(outletsToAdd([kept('ukr.net', 9), kept('c.ua', 3)], [], [], settings)).toEqual([kept('c.ua', 3)])
  })

  it('merge the stored outlets of one domain, off if any is, with one feed, the domain’s own first (I-21)', () => {
    const early = new Date('2026-11-30T05:00:00Z')
    const stored = [
      anOutlet('amp.znaj.ua', { keptRuns: 9, feedUrl: 'https://amp.znaj.ua/rss', addedAt: early }),
      anOutlet('tck.znaj.ua', { keptRuns: 4, state: 'off', topics: ['mobilisation'] }),
      anOutlet('znaj.ua', { keptRuns: 5, feedUrl: 'https://znaj.ua/rss' }),
      anOutlet('sport.rbc.ua', { feedMissing: 'refused' }),
      anOutlet('transport.novyny.live', { keptRuns: 3, feedUrl: 'https://novyny.live/rss/t' }),
      anOutlet('odesa.novyny.live', { keptRuns: 6, feedUrl: 'https://novyny.live/rss/o' }),
      anOutlet('nv.ua')
    ]

    expect(mergedOutlets(stored)).toEqual([
      {
        merged: anOutlet('znaj.ua', {
          state: 'off',
          topics: ['economy', 'mobilisation'],
          keptRuns: 9,
          feedUrl: 'https://znaj.ua/rss',
          addedAt: early
        }),
        from: ['amp.znaj.ua', 'tck.znaj.ua', 'znaj.ua']
      },
      { merged: anOutlet('rbc.ua', { feedMissing: 'refused' }), from: ['sport.rbc.ua'] },
      {
        merged: anOutlet('novyny.live', { keptRuns: 6, feedUrl: 'https://novyny.live/rss/o' }),
        from: ['transport.novyny.live', 'odesa.novyny.live']
      }
    ])
    expect(mergedOutlets([anOutlet('nv.ua')])).toEqual([])
    expect(mergedOutlets([anOutlet('a.nv.ua')])).toEqual([{ merged: anOutlet('nv.ua'), from: ['a.nv.ua'] }])
  })

  it('take a host with and without www. as one outlet, adding up its runs and topics', () => {
    expect(
      mergeKeptOutlets([
        { domain: 'www.nv.ua', runIds: ['r1', 'r2'], topics: ['economy'] },
        { domain: 'nv.ua', runIds: ['r2', 'r3'], topics: ['armed-forces', 'economy'] },
        { domain: 'unian.ua', runIds: ['r1'], topics: [] }
      ])
    ).toEqual([
      { domain: 'nv.ua', runs: 3, topics: ['armed-forces', 'economy'] },
      { domain: 'unian.ua', runs: 1, topics: [] }
    ])
  })

  it('add an outlet kept in at least the file’s number of runs, the most kept first', () => {
    expect(
      outletsToAdd([kept('a.ua', 3), kept('b.ua', 2), kept('d.ua', 5), kept('c.ua', 5)], [], [], SETTINGS).map(
        ({ domain }) => domain
      )
    ).toEqual(['c.ua', 'd.ua', 'a.ua'])
  })

  it('never add a stored outlet again, one switched off included', () => {
    const stored = [anOutlet('a.ua'), anOutlet('b.ua', { state: 'off' })]
    expect(outletsToAdd([kept('a.ua', 9), kept('b.ua', 9), kept('c.ua', 3)], stored, [], SETTINGS)).toEqual([
      kept('c.ua', 3)
    ])
  })

  it('never add a blocked domain or one of its subdomains', () => {
    expect(
      outletsToAdd([kept('rt.com', 9), kept('news.rt.com', 9), kept('c.ua', 3)], [], ['rt.com'], SETTINGS)
    ).toEqual([kept('c.ua', 3)])
  })

  it('stop at the cap of outlets added, those switched off counted', () => {
    const stored = [anOutlet('a.ua'), anOutlet('b.ua', { state: 'off' })]
    const settings = { minKeptRuns: 1, maxAdded: 3, neverAdd: [] }
    expect(outletsToAdd([kept('c.ua', 2), kept('d.ua', 1)], stored, [], settings)).toEqual([kept('c.ua', 2)])
    expect(outletsToAdd([kept('c.ua', 2)], [...stored, anOutlet('e.ua'), anOutlet('f.ua')], [], settings)).toEqual([])
  })
})

describe('the outlets without a run that is cleared (task 6.17)', () => {
  const SETTINGS_OF_TWO = { minKeptRuns: 2, maxAdded: 30, neverAdd: [] }
  type Kept = Readonly<Record<string, readonly string[]>>
  /** The hosts of `kept` (a domain and the runs that kept it, in the topic of the run) with and without the run `r9`. */
  const without = (
    stored: readonly Outlet[],
    kept: Kept,
    settings: Parameters<typeof outletsWithoutRun>[3] = SETTINGS_OF_TWO,
    blocked: readonly string[] = []
  ): OutletsWithoutRun => {
    const hosts = (runsOf: (runIds: readonly string[]) => readonly string[]): KeptHost[] =>
      Object.entries(kept)
        .map(([domain, runIds]) => ({
          domain,
          runIds: runsOf(runIds),
          topics: runsOf(runIds).map((runId) => `topic-${runId}`)
        }))
        .filter(({ runIds }) => runIds.length > 0)
    return outletsWithoutRun(
      'r9',
      {
        stored,
        kept: hosts((runIds) => runIds),
        keptByOthers: hosts((runIds) => runIds.filter((runId) => runId !== 'r9'))
      },
      blocked,
      settings
    )
  }
  const ofRun = (domain: string, changes: Partial<Outlet> = {}): Outlet =>
    anOutlet(domain, { addedByRun: 'r9', keptRuns: 2, topics: ['topic-r1', 'topic-r9'], ...changes })

  it('lose those the run added, and none another run added, or that has no run', () => {
    const stored = [
      ofRun('a.ua'),
      ofRun('b.ua', { addedByRun: 'r8' }),
      anOutlet('c.ua', { keptRuns: 2, topics: ['topic-r1', 'topic-r9'] })
    ]
    const result = without(stored, { 'www.a.ua': ['r1', 'r9'], 'b.ua': ['r1', 'r9'], 'c.ua': ['r1', 'r9'] })

    expect(result).toEqual({
      removed: ['a.ua'],
      staying: [],
      counted: [
        { domain: 'b.ua', runs: 1, topics: ['topic-r1'] },
        { domain: 'c.ua', runs: 1, topics: ['topic-r1'] }
      ]
    })
  })

  it.each<[string, Partial<Outlet>]>([
    ['switched off', { state: 'off', switchedByHand: true }],
    ['switched off and on again', { switchedByHand: true }],
    ['given a feed by hand', { feedUrl: 'https://a.ua/rss', feedByHand: true }],
    ['with its feed removed by hand', { feedMissing: 'removed' }]
  ])('keep one that an administrator has changed: %s', (_name, changes) => {
    expect(without([ofRun('a.ua', changes)], { 'a.ua': ['r1', 'r9'] })).toEqual({
      removed: [],
      staying: ['a.ua'],
      counted: [{ domain: 'a.ua', runs: 1, topics: ['topic-r1'] }]
    })
  })

  it.each<[string, Partial<Outlet>]>([
    ['a feed a search found', { feedUrl: 'https://a.ua/rss', feedSearchedAt: new Date() }],
    ['a feed a search did not find', { feedMissing: 'none' }],
    ['a site that refused the search', { feedMissing: 'refused' }]
  ])('lose one with %s: no administrator changed it', (_name, changes) => {
    expect(without([ofRun('a.ua', changes)], { 'a.ua': ['r1', 'r9'] }).removed).toEqual(['a.ua'])
  })

  it('keep one that the other runs alone would have added', () => {
    const stored = [ofRun('a.ua', { keptRuns: 3, topics: ['topic-r1', 'topic-r10', 'topic-r9'] })]
    expect(without(stored, { 'a.ua': ['r1', 'r9', 'r10'] })).toEqual({
      removed: [],
      staying: ['a.ua'],
      counted: [{ domain: 'a.ua', runs: 2, topics: ['topic-r1', 'topic-r10'] }]
    })
  })

  it('lose one that the other runs would not have added: blocked since, or with no room left for it', () => {
    const kept = { 'a.ua': ['r1', 'r2', 'r9'] }
    expect(without([ofRun('a.ua')], kept, SETTINGS_OF_TWO, ['a.ua']).removed).toEqual(['a.ua'])
    const full = { ...SETTINGS_OF_TWO, maxAdded: 1 }
    expect(without([ofRun('a.ua'), anOutlet('b.ua')], kept, full).removed).toEqual(['a.ua'])
    expect(without([ofRun('a.ua')], kept, full).removed).toEqual([])
  })

  it('count none for an outlet only the cleared run kept, and leave one no record speaks of and one already right', () => {
    const stored = [
      anOutlet('hand.ua', { addedByHand: true, keptRuns: 1, topics: ['topic-r9'] }),
      anOutlet('old.ua', { keptRuns: 7 }),
      anOutlet('same.ua', { keptRuns: 1, topics: ['topic-r1'] })
    ]
    expect(without(stored, { 'hand.ua': ['r9'], 'same.ua': ['r1'] })).toEqual({
      removed: [],
      staying: [],
      counted: [{ domain: 'hand.ua', runs: 0, topics: [] }]
    })
  })

  it('count again when only the topics change', () => {
    const stored = [anOutlet('a.ua', { keptRuns: 1, topics: ['topic-r2'] })]
    expect(without(stored, { 'a.ua': ['r1'] }).counted).toEqual([{ domain: 'a.ua', runs: 1, topics: ['topic-r1'] }])
  })

  it('are no longer those of a run once merged', () => {
    const [merge] = mergedOutlets([ofRun('a.ua'), ofRun('news.a.ua')])
    expect(merge?.merged).not.toHaveProperty('addedByRun')
  })
})
