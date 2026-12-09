import { ManageFeeds } from '../../../../src/application/outlets/manage-feeds'
import type { FeedReading } from '../../../../src/application/ports/feed-reader'
import { formatFeeds } from '../../../../src/interfaces/admin-bot/format-feeds'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

const NOW = new Date('2026-12-09T05:00:00Z')

describe('the feeds an administrator sees and changes (task 8.8)', () => {
  let store: MemoryOutlets
  let reading: FeedReading

  const manage = (): ManageFeeds =>
    new ManageFeeds({
      owner: [],
      outlets: store,
      states: {
        all: () =>
          Promise.resolve([
            { url: 'https://a.ua/rss', answeredAt: NOW, items: 20 },
            { url: 'https://b.ua/rss', answeredAt: NOW, failedAt: new Date('2026-12-09T06:00:00Z'), reason: '403' }
          ]),
        answered: () => Promise.resolve()
      },
      reader: { read: () => Promise.resolve(reading) },
      clock: { now: () => NOW },
      refused: []
    })

  beforeEach(() => {
    reading = { items: 3 }
    store = new MemoryOutlets([
      anOutlet('a.ua', { feedUrl: 'https://a.ua/rss' }),
      anOutlet('b.ua', { feedUrl: 'https://b.ua/rss' }),
      anOutlet('c.ua', { feedMissing: 'refused' }),
      anOutlet('d.ua'),
      anOutlet('off.ua', { state: 'off' })
    ])
  })

  it('lists how each feed fared and why an outlet has none', async () => {
    const text = formatFeeds(await manage().list())

    expect(text).toContain('a.ua — знайдена; відповіла 09.12, 07:00, новин: 20')
    expect(text).toContain('b.ua — знайдена; не відповіла 09.12, 08:00: 403')
    expect(text).toContain('c.ua — сайт відмовляє в запиті\nd.ua — ще не шукали')
    expect(text).not.toContain('off.ua')
  })

  it('refuses an address that is no feed', async () => {
    reading = { reason: 'the answer is not a feed' }

    expect(await manage().add('https://c.ua/page')).toEqual({
      outcome: 'notAFeed',
      domain: 'c.ua',
      reason: 'the answer is not a feed'
    })
    expect(store.outlets.get('c.ua')?.feedUrl).toBeUndefined()
  })

  it('makes an outlet for a feed of a new domain, which goes with the feed', async () => {
    const feeds = manage()

    await feeds.add('https://new.ua/rss')
    expect(store.outlets.get('new.ua')).toMatchObject({ addedByHand: true, feedByHand: true, keptRuns: 0 })

    await feeds.remove('new.ua')
    expect(store.outlets.has('new.ua')).toBe(false)
  })

  it('keeps a found outlet whose feed is removed, and says when the outlet of an added feed is off', async () => {
    const feeds = manage()

    await feeds.remove('a.ua')
    expect(store.outlets.get('a.ua')).toEqual(anOutlet('a.ua', { feedMissing: 'removed' }))
    expect(await feeds.add('https://off.ua/rss')).toMatchObject({ outcome: 'added', off: true })
  })

  it('keeps which run added an outlet, and that it was switched, when its feed is changed (task 6.17)', async () => {
    const ofRun = { addedByRun: 'run-1', switchedByHand: true } as const
    store.outlets.set('a.ua', anOutlet('a.ua', { feedUrl: 'https://a.ua/rss', ...ofRun }))
    const feeds = manage()

    await feeds.remove('a.ua')
    expect(store.outlets.get('a.ua')).toEqual(anOutlet('a.ua', { feedMissing: 'removed', ...ofRun }))
    await feeds.add('https://a.ua/feed')
    expect(store.outlets.get('a.ua')).toEqual(
      anOutlet('a.ua', { feedUrl: 'https://a.ua/feed', feedByHand: true, ...ofRun })
    )
  })
})
