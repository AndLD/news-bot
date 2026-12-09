import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { ScheduleTimes } from '../../../../src/application/schedule/schedule-times'
import { TimesSource } from '../../../../src/domain/schedule-times'
import { MongoScheduleStateRepository } from '../../../../src/infrastructure/mongodb/mongo-schedule-state-repository'
import { MongoScheduleTimesRepository } from '../../../../src/infrastructure/mongodb/mongo-schedule-times-repository'
import { RecordingScheduleTarget } from '../../../support/fakes/memory-schedule-times'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

describe('MongoScheduleTimesRepository', () => {
  const db = useTestDatabase()
  let repository: MongoScheduleTimesRepository

  beforeAll(async () => {
    await new MongoScheduleStateRepository(db()).ensureIndexes()
    repository = new MongoScheduleTimesRepository(db())
  })

  it('reads none when no times were ever stored', async () => {
    expect(await repository.read()).toBeUndefined()
  })

  it('keeps one document of the times, replaced at each save', async () => {
    await repository.save(['07:00'])
    await repository.save(['08:15', '16:30'])
    expect(await repository.read()).toEqual(['08:15', '16:30'])
    expect(await db().collection('settings').countDocuments({ id: 'schedule-times' })).toBe(1)
  })

  it('keeps the times beside the switch of the schedule, which neither changes', async () => {
    const state = new MongoScheduleStateRepository(db())
    await state.save('paused')
    await repository.save(['09:00'])
    await repository.clear()
    expect(await state.read()).toBe('paused')
    expect(await db().collection('settings').countDocuments()).toBe(1)
  })

  it('drops the stored times and says whether there were some', async () => {
    await repository.save(['07:00'])
    expect(await repository.clear()).toBe(true)
    expect(await repository.read()).toBeUndefined()
    expect(await repository.clear()).toBe(false)
  })

  it.each([[[]], [['25:00']], ['07:00'], [undefined]])(
    'reads stored times it cannot arm (%p) as none',
    async (times) => {
      await db().collection('settings').insertOne({ id: 'schedule-times', times })
      expect(await repository.read()).toBeUndefined()
    }
  )

  it('keeps the times for a process that starts later, as after a restart, over SEARCH_SCHEDULE', async () => {
    const before = new ScheduleTimes({
      store: repository,
      defaults: ['07:00'],
      schedule: new RecordingScheduleTarget()
    })
    await before.set('10:00')

    const schedule = new RecordingScheduleTarget()
    const restarted = new ScheduleTimes({
      store: new MongoScheduleTimesRepository(db()),
      defaults: ['07:00'],
      schedule
    })
    expect(await restarted.load()).toEqual({ times: ['10:00'], source: TimesSource.AdminBot })
    expect(schedule.armed).toEqual([['10:00']])
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoScheduleTimesRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.read()).rejects.toThrow('the store failed to read the times of the schedule')
    await expect(closed.save(['07:00'])).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.clear()).rejects.toThrow('the store failed to drop the times of the schedule')
  })
})
