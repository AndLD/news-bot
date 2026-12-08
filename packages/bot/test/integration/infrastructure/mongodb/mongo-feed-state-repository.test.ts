import { MongoFeedStateRepository } from '../../../../src/infrastructure/mongodb/mongo-feed-state-repository'
import { MongoOutletRepository } from '../../../../src/infrastructure/mongodb/mongo-outlet-repository'
import { anOutlet } from '../../../support/fakes/memory-outlets'
import { useTestDatabase } from '../../support/test-database'

const URL = 'https://nv.ua/rss'
const FIRST = new Date('2026-12-08T05:00:00Z')
const LATER = new Date('2026-12-09T05:00:00Z')

describe('the stores of the feed search (task 8.8)', () => {
  const db = useTestDatabase()

  it('keeps one state a feed, a failure beside what it answered before', async () => {
    const states = new MongoFeedStateRepository(db())
    await states.ensureIndexes()

    await states.answered(URL, 20, FIRST)
    await states.failed(URL, 'status 403', LATER)

    expect(await states.all()).toEqual([
      { url: URL, items: 20, answeredAt: FIRST, reason: 'status 403', failedAt: LATER }
    ])
  })

  it('records a search of an outlet’s feed, and leaves a feed an administrator added or removed', async () => {
    const outlets = new MongoOutletRepository(db())
    const hand = anOutlet('hand.ua', { feedUrl: URL, feedByHand: true })
    const removed = anOutlet('removed.ua', { feedMissing: 'removed' })
    await outlets.add([anOutlet('a.ua', { feedMissing: 'none' }), anOutlet('b.ua', { feedUrl: URL }), hand, removed])

    await outlets.setFeed('a.ua', { feedUrl: URL }, LATER)
    await outlets.setFeed('b.ua', undefined, LATER)
    await outlets.setFeed('hand.ua', { feedMissing: 'none' }, LATER)
    await outlets.setFeed('removed.ua', { feedUrl: URL }, LATER)

    expect(await outlets.all()).toEqual([
      anOutlet('a.ua', { feedUrl: URL, feedSearchedAt: LATER }),
      anOutlet('b.ua', { feedUrl: URL, feedSearchedAt: LATER }),
      hand,
      removed
    ])
  })
})
