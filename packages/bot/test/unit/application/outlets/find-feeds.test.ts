import { FindFeeds } from '../../../../src/application/outlets/find-feeds'
import { RecordFeedStates } from '../../../../src/application/outlets/record-feed-states'
import type { FeedState } from '../../../../src/domain/feed-state'
import type { FeedSearch } from '../../../../src/domain/outlet'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

const NOW = new Date('2026-12-09T05:00:00Z')
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * 24 * 60 * 60_000)
const FAILING = 'https://failing.ua/rss'

describe('the one search of the feeds (task 8.8)', () => {
  let store: MemoryOutlets
  let states: FeedState[]
  let finds: Record<string, string>
  let asked: string[]

  const findFeeds = (fileFeeds: readonly { readonly domain: string }[] = []): FindFeeds =>
    new FindFeeds({
      outlets: store,
      states: { all: () => Promise.resolve(states) },
      finder: {
        find: (domain): Promise<FeedSearch> => {
          asked.push(domain)
          const feedUrl = finds[domain]
          return Promise.resolve(feedUrl === undefined ? { feedMissing: 'none' } : { feedUrl })
        }
      },
      clock: { now: () => NOW },
      blocked: ['rt.com'],
      fileFeeds,
      log: { info: () => undefined }
    })

  beforeEach(() => {
    asked = []
    finds = { 'none.ua': 'https://none.ua/rss' }
    states = [{ url: FAILING, answeredAt: daysAgo(3), failedAt: daysAgo(1) }]
    store = new MemoryOutlets([
      anOutlet('none.ua', { feedMissing: 'refused' }),
      anOutlet('failing.ua', { feedUrl: FAILING, feedSearchedAt: daysAgo(8) }),
      anOutlet('working.ua', { feedUrl: 'https://working.ua/rss' }),
      anOutlet('recent.ua', { feedSearchedAt: daysAgo(2) }),
      anOutlet('off.ua', { state: 'off' }),
      anOutlet('hand.ua', { feedUrl: 'https://hand.ua/rss', feedByHand: true }),
      anOutlet('removed.ua', { feedMissing: 'removed' }),
      anOutlet('rt.com')
    ])
  })

  it('searches once a week the outlets with no feed or a failing one, and keeps a failing address it cannot replace', async () => {
    expect(await findFeeds().due()).toEqual({ searched: 2, found: ['none.ua'] })

    expect(asked.sort()).toEqual(['failing.ua', 'none.ua'])
    expect(store.outlets.get('none.ua')).toEqual(
      anOutlet('none.ua', { feedUrl: 'https://none.ua/rss', feedSearchedAt: NOW })
    )
    expect(store.outlets.get('failing.ua')).toEqual(anOutlet('failing.ua', { feedUrl: FAILING, feedSearchedAt: NOW }))
  })

  it('searches every outlet that needs a feed when an administrator asks, and replaces a failing one', async () => {
    finds = { 'failing.ua': 'https://failing.ua/new' }

    expect(await findFeeds().all()).toEqual({ searched: 3, found: ['failing.ua'] })

    expect(asked.sort()).toEqual(['failing.ua', 'none.ua', 'recent.ua'])
    expect(store.outlets.get('failing.ua')?.feedUrl).toBe('https://failing.ua/new')
    expect(store.outlets.get('recent.ua')?.feedMissing).toBe('none')
  })

  it('leaves out an outlet whose feed the sources file lists, and searches it again once the file drops it (I-28)', async () => {
    const inFile = [{ domain: 'www.none.ua' }]

    expect(await findFeeds(inFile).all()).toEqual({ searched: 2, found: [] })
    expect(await findFeeds(inFile).search('none.ua')).toBeUndefined()
    expect(asked.sort()).toEqual(['failing.ua', 'recent.ua'])

    asked = []
    expect(await findFeeds().all()).toEqual({ searched: 3, found: ['none.ua'] })
    expect(asked).toContain('none.ua')
  })

  it('works one search at a time', async () => {
    const search = findFeeds()
    const first = search.all()

    expect(await search.due()).toBeUndefined()
    await first
    expect(await search.due()).toEqual({ searched: 0, found: [] })
  })

  it('records how a feed fared, and only logs a store that fails', async () => {
    const written: unknown[] = []
    const warned: string[] = []
    const record = new RecordFeedStates(
      {
        answered: (...answer) => Promise.resolve(void written.push(answer)),
        failed: () => Promise.reject(new Error('down'))
      },
      { now: () => NOW },
      { warn: (_fields, message) => warned.push(message) }
    )

    await record.answered(FAILING, 12)
    await record.failed(FAILING, 'status 403')

    expect(written).toEqual([[FAILING, 12, NOW]])
    expect(warned).toEqual(['how a feed fared could not be recorded'])
  })
})
