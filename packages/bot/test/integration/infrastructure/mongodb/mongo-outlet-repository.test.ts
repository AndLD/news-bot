import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { MongoOutletRepository } from '../../../../src/infrastructure/mongodb/mongo-outlet-repository'
import { anOutlet } from '../../../support/fakes/memory-outlets'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

describe('MongoOutletRepository', () => {
  const db = useTestDatabase()
  let repository: MongoOutletRepository

  beforeAll(async () => {
    repository = new MongoOutletRepository(db())
    await repository.ensureIndexes()
    await repository.ensureIndexes()
  })

  it('reads none when the runs found none', async () => {
    expect(await repository.all()).toEqual([])
  })

  it('stores the outlets by domain, adds one already stored never again, and reads them back by domain', async () => {
    const nv = anOutlet('nv.ua', { feedUrl: 'https://nv.ua/rss' })
    const unian = anOutlet('unian.ua', { topics: ['economy', 'local/kyiv'] })
    await repository.add([unian, nv])
    await repository.add([{ ...nv, keptRuns: 99, state: 'off' }])
    await repository.add([])

    expect(await repository.all()).toEqual([nv, unian])
    expect(await db().collection('outlets').countDocuments()).toBe(2)
  })

  it('updates how often a stored outlet was kept and its topics, and ignores one not stored', async () => {
    await repository.add([anOutlet('nv.ua')])
    await repository.updateKept([
      { domain: 'nv.ua', runs: 7, topics: ['armed-forces'] },
      { domain: 'unian.ua', runs: 9, topics: [] }
    ])
    await repository.updateKept([])

    expect(await repository.all()).toEqual([anOutlet('nv.ua', { keptRuns: 7, topics: ['armed-forces'] })])
  })

  it('switches a stored outlet and says whether it is stored', async () => {
    await repository.add([anOutlet('nv.ua')])

    expect(await repository.setState('nv.ua', 'off')).toBe(true)
    expect(await repository.setState('bbc.com', 'off')).toBe(false)
    expect(await repository.all()).toEqual([anOutlet('nv.ua', { state: 'off', switchedByHand: true })])
  })

  it('throws StoreFailed when the store cannot be reached', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoOutletRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.all()).rejects.toThrow('the store failed to read the outlets')
    await expect(closed.add([anOutlet('nv.ua')])).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.updateKept([{ domain: 'nv.ua', runs: 1, topics: [] }])).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.setState('nv.ua', 'off')).rejects.toBeInstanceOf(StoreFailed)
  })
})
