import { mergeKeptOutlets, outletDomainOf, outletsToAdd } from '../../../src/domain/outlet'
import { anOutlet } from '../../support/fakes/memory-outlets'

const SETTINGS = { minKeptRuns: 3, maxAdded: 30 }
const kept = (domain: string, runs: number): { domain: string; runs: number; topics: string[] } => ({
  domain,
  runs,
  topics: ['economy']
})

describe('the outlets the runs find', () => {
  it('are known by their host in lower case without www.', () => {
    expect(outletDomainOf('WWW.Pravda.com.ua')).toBe('pravda.com.ua')
    expect(outletDomainOf('news.pravda.com.ua')).toBe('news.pravda.com.ua')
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
    const settings = { minKeptRuns: 1, maxAdded: 3 }
    expect(outletsToAdd([kept('c.ua', 2), kept('d.ua', 1)], stored, [], settings)).toEqual([kept('c.ua', 2)])
    expect(outletsToAdd([kept('c.ua', 2)], [...stored, anOutlet('e.ua'), anOutlet('f.ua')], [], settings)).toEqual([])
  })
})
