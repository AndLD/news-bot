import { FindOutlets } from '../../../../src/application/outlets/find-outlets'
import type { Outlet } from '../../../../src/domain/outlet'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

const NOW = new Date('2026-12-05T05:00:00Z')
type KeptHost = { domain: string; runIds: string[]; topics: string[] }
const host = (domain: string, runs: number, topics = ['economy']): KeptHost => ({
  domain,
  runIds: Array.from({ length: runs }, (_, index) => `run-${String(index)}`),
  topics
})

describe('finding the outlets of the news the runs keep', () => {
  let store: MemoryOutlets
  let kept: KeptHost[]
  let notices: (readonly Outlet[])[]
  let noticeFails: boolean
  let asked: string[]
  const logged: { level: string; fields: object; message: string }[] = []

  const findOutlets = (findFeeds = true): FindOutlets =>
    new FindOutlets({
      candidates: { keptHosts: () => Promise.resolve(kept) },
      outlets: store,
      feeds: {
        search: (domain) => {
          asked.push(domain)
          return Promise.resolve({
            ...(domain === 'nv.ua' ? { feedUrl: 'https://nv.ua/rss' } : { feedMissing: 'refused' as const }),
            feedSearchedAt: NOW
          })
        }
      },
      notice: {
        outletsAdded: (outlets) => {
          notices.push(outlets)
          return noticeFails ? Promise.reject(new Error('Telegram is down')) : Promise.resolve()
        }
      },
      clock: { now: () => NOW },
      log: {
        info: (fields, message) => logged.push({ level: 'info', fields, message }),
        warn: (fields, message) => logged.push({ level: 'warn', fields, message })
      },
      settings: { minKeptRuns: 3, maxAdded: 30, findFeeds, neverAdd: ['ukr.net'] },
      blocked: ['rt.com']
    })

  beforeEach(() => {
    store = new MemoryOutlets([anOutlet('pravda.com.ua', { keptRuns: 3, topics: ['economy'] })])
    kept = []
    notices = []
    noticeFails = false
    asked = []
    logged.length = 0
  })

  it('adds the outlets kept in enough runs, active with their feed when one is found, and tells the administrators', async () => {
    kept = [
      host('www.nv.ua', 3, ['armed-forces']),
      host('unian.ua', 4),
      host('tsn.ua', 2),
      host('rt.com', 9),
      host('www.ukr.net', 9)
    ]

    await findOutlets().update('run-9')

    const added = [
      {
        domain: 'unian.ua',
        state: 'active',
        topics: ['economy'],
        keptRuns: 4,
        feedMissing: 'refused',
        feedSearchedAt: NOW,
        addedByRun: 'run-9',
        addedAt: NOW
      },
      {
        domain: 'nv.ua',
        state: 'active',
        topics: ['armed-forces'],
        keptRuns: 3,
        feedUrl: 'https://nv.ua/rss',
        feedSearchedAt: NOW,
        addedByRun: 'run-9',
        addedAt: NOW
      }
    ]
    expect(notices).toEqual([added])
    expect(await store.all()).toEqual([added[1], anOutlet('pravda.com.ua'), added[0]])
    expect(asked).toEqual(['unian.ua', 'nv.ua'])
    expect(logged).toEqual([
      { level: 'info', fields: { runId: 'run-9', outlets: ['unian.ua', 'nv.ua'] }, message: 'outlets were added' }
    ])
  })

  it('updates how often a stored outlet was kept and its topics, and tells no one when it adds none', async () => {
    kept = [host('pravda.com.ua', 7, ['economy', 'local/cities'])]

    await findOutlets().update('run-9')

    expect(store.outlets.get('pravda.com.ua')).toMatchObject({ keptRuns: 7, topics: ['economy', 'local/cities'] })
    expect(notices).toEqual([])
  })

  it('looks for no feed when the file turns it off', async () => {
    kept = [host('nv.ua', 3)]

    await findOutlets(false).update('run-9')

    expect(asked).toEqual([])
    expect(store.outlets.get('nv.ua')).not.toHaveProperty('feedUrl')
  })

  it('logs a store that fails, and never throws', async () => {
    store.down = true
    kept = [host('nv.ua', 3)]

    await expect(findOutlets().update('run-9')).resolves.toBeUndefined()

    expect(notices).toEqual([])
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['warn', 'the outlets of the runs could not be updated']
    ])
    expect(logged[0]?.fields).toMatchObject({ runId: 'run-9' })
  })

  it('keeps the outlets added when the notice cannot be sent, and logs it', async () => {
    kept = [host('nv.ua', 3)]
    noticeFails = true

    await findOutlets().update('run-9')

    expect(store.outlets.has('nv.ua')).toBe(true)
    expect(logged.map(({ message }) => message)).toEqual([
      'outlets were added',
      'the notice of the outlets added could not be sent'
    ])
  })
})
