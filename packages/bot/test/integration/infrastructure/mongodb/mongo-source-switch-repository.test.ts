import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { SourceStateOrigin } from '../../../../src/domain/news-source'
import { MongoScheduleStateRepository } from '../../../../src/infrastructure/mongodb/mongo-schedule-state-repository'
import { MongoSourceSwitchRepository } from '../../../../src/infrastructure/mongodb/mongo-source-switch-repository'
import { aSource, sourcesOf } from '../../../support/builders/source'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

const noSearch = { search: () => Promise.resolve([]) }

describe('MongoSourceSwitchRepository', () => {
  const db = useTestDatabase()
  let repository: MongoSourceSwitchRepository

  beforeAll(async () => {
    await new MongoScheduleStateRepository(db()).ensureIndexes()
    repository = new MongoSourceSwitchRepository(db())
  })

  it('reads no switch when none was ever stored', async () => {
    expect(await repository.read()).toEqual(new Map())
  })

  it('keeps one document for each switched source, replaced at each save, beside the settings of the schedule', async () => {
    const schedule = new MongoScheduleStateRepository(db())
    await schedule.save('paused')
    await repository.save('tavily', false)
    await repository.save('tavily', true)
    await repository.save('rss', false)

    expect(await repository.read()).toEqual(
      new Map([
        ['tavily', true],
        ['rss', false]
      ])
    )
    expect(await db().collection('settings').countDocuments({ id: 'source:tavily' })).toBe(1)
    expect(await schedule.read()).toBe('paused')
  })

  it('drops the switch of a source and says whether there was one', async () => {
    await repository.save('tavily', false)
    await repository.save('rss', false)
    expect(await repository.clear('tavily')).toBe(true)
    expect(await repository.clear('tavily')).toBe(false)
    expect([...(await repository.read()).keys()]).toEqual(['rss'])
  })

  it('reads a stored state that is not a boolean as no switch', async () => {
    await db().collection('settings').insertOne({ id: 'source:tavily', enabled: 'no' })
    expect(await repository.read()).toEqual(new Map())
  })

  it('keeps a switch for a process that starts later, as after a restart, over the sources file', async () => {
    await sourcesOf([aSource(noSearch, 'tavily')], { switches: repository }).switchTo('tavily', false)

    const restarted = sourcesOf([aSource(noSearch, 'tavily')], {
      switches: new MongoSourceSwitchRepository(db())
    })
    expect(await restarted.states()).toEqual([
      { id: 'tavily', kind: 'tavily', enabled: false, from: SourceStateOrigin.Admin }
    ])
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoSourceSwitchRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.read()).rejects.toThrow('the store failed to read the switches of the sources')
    await expect(closed.save('tavily', true)).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.clear('tavily')).rejects.toThrow('the store failed to drop the switch of the source tavily')
  })
})
