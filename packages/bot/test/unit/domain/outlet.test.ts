import { mergedOutlets, mergeKeptOutlets, outletDomainOf, outletsToAdd } from '../../../src/domain/outlet'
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
