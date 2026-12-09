import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { listNewsItem, skipNewsItem } from '../../../../src/domain/news-item'
import { NewsItemState } from '../../../../src/domain/news-item-state'
import { MongoNewsItemRepository } from '../../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { aNewsItem } from '../../../support/builders/news-item'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

describe('MongoNewsItemRepository', () => {
  const db = useTestDatabase()
  let repository: MongoNewsItemRepository

  beforeAll(async () => {
    repository = new MongoNewsItemRepository(db())
    await repository.ensureIndexes()
  })

  it('stores new items with their topic and state, and reads those of a run in order', async () => {
    const items = [
      aNewsItem({ id: 'b', placement: { topicId: 'local', partId: 'cities' } }),
      aNewsItem({ id: 'a' }),
      aNewsItem({ id: 'c', runId: 'run-2' })
    ]
    expect(await repository.addNew(items)).toEqual(items)
    expect(await repository.ofRun('run-1')).toEqual(items.slice(0, 2))
    expect(await repository.ofRun('run-2')).toEqual([items[2]])
  })

  it('tells which normalized links a stored item has', async () => {
    await repository.addNew([aNewsItem({ id: 'a', link: 'https://www.example.com/story/?utm_source=x' })])

    expect(await repository.storedLinks(['example.com/story', 'example.com/other'])).toEqual(
      new Set(['example.com/story'])
    )
    expect(await repository.storedLinks([])).toEqual(new Set())
  })

  it('keeps the normalized link unique, across runs and inside a batch', async () => {
    await repository.addNew([aNewsItem({ id: 'a', link: 'https://example.com/story' })])
    const again = aNewsItem({ id: 'b', runId: 'run-2', link: 'http://www.example.com/story/?utm_source=x' })
    const fresh = aNewsItem({ id: 'c', runId: 'run-2', link: 'https://example.com/other' })
    const twin = aNewsItem({ id: 'd', runId: 'run-2', link: 'https://example.com/other#top' })

    expect(await repository.addNew([again, fresh, twin])).toEqual([fresh])
    expect(await repository.ofRun('run-2')).toEqual([fresh])
    expect(await db().collection('news_items').findOne({ id: 'c' })).toMatchObject({
      normalizedLink: 'example.com/other'
    })
  })

  it('stores nothing for no items', async () => {
    expect(await repository.addNew([])).toEqual([])
  })

  it('does not take a duplicate id for a stored link, and fails', async () => {
    await repository.addNew([aNewsItem({ id: 'a' })])
    await expect(repository.addNew([aNewsItem({ id: 'a', link: 'https://example.com/elsewhere' })])).rejects.toThrow(
      'the store failed to store the news items'
    )
  })

  it('saves the states the post gave the items', async () => {
    const [first, second] = [aNewsItem({ id: 'a' }), aNewsItem({ id: 'b' })]
    await repository.addNew([first, second])
    await repository.saveStates([listNewsItem(first), skipNewsItem(second)])
    await repository.saveStates([])
    expect((await repository.ofRun('run-1')).map((item) => item.state)).toEqual([
      NewsItemState.Listed,
      NewsItemState.Skipped
    ])
  })

  it('reads the items published since a time, oldest first', async () => {
    const at = (iso: string): Date => new Date(iso)
    await repository.addNew([
      aNewsItem({ id: 'new', publishedAt: at('2026-12-01T10:00:00Z') }),
      aNewsItem({ id: 'old', publishedAt: at('2026-11-29T10:00:00Z') }),
      aNewsItem({ id: 'edge', publishedAt: at('2026-11-30T10:00:00Z') })
    ])
    const recent = await repository.publishedSince(at('2026-11-30T10:00:00Z'))
    expect(recent.map((item) => item.id)).toEqual(['edge', 'new'])
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoNewsItemRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.addNew([aNewsItem()])).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.ofRun('run-1')).rejects.toBeInstanceOf(StoreFailed)
  })
})
