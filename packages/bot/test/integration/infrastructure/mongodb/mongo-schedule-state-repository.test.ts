import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { ScheduleSwitch, SwitchOutcome } from '../../../../src/application/schedule/schedule-switch'
import { ScheduleState } from '../../../../src/domain/schedule-state'
import { MongoScheduleStateRepository } from '../../../../src/infrastructure/mongodb/mongo-schedule-state-repository'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

describe('MongoScheduleStateRepository', () => {
  const db = useTestDatabase()
  let repository: MongoScheduleStateRepository

  beforeAll(async () => {
    repository = new MongoScheduleStateRepository(db())
    await repository.ensureIndexes()
    await repository.ensureIndexes()
  })

  it('reads running when no state was ever stored', async () => {
    expect(await repository.read()).toBe(ScheduleState.Running)
  })

  it('keeps one document of the schedule, replaced at each save', async () => {
    await repository.save(ScheduleState.Paused)
    expect(await repository.read()).toBe(ScheduleState.Paused)
    await repository.save(ScheduleState.Running)
    expect(await repository.read()).toBe(ScheduleState.Running)
    expect(await db().collection('settings').countDocuments()).toBe(1)
  })

  it('reads a state it does not know as running', async () => {
    await db().collection('settings').insertOne({ id: 'schedule', state: 'stopped' })
    expect(await repository.read()).toBe(ScheduleState.Running)
  })

  it('keeps the pause for a process that starts later, as after a restart', async () => {
    expect(await new ScheduleSwitch(repository).pause()).toBe(SwitchOutcome.Changed)

    const restarted = new ScheduleSwitch(new MongoScheduleStateRepository(db()))
    expect(await restarted.isPaused()).toBe(true)
    expect(await restarted.pause()).toBe(SwitchOutcome.Unchanged)
    expect(await restarted.resume()).toBe(SwitchOutcome.Changed)
    expect(await repository.read()).toBe(ScheduleState.Running)
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoScheduleStateRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.read()).rejects.toThrow('the store failed to read the state of the schedule')
    await expect(closed.save(ScheduleState.Paused)).rejects.toBeInstanceOf(StoreFailed)
  })
})
