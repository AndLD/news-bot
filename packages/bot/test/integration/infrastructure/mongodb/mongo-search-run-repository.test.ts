import { MongoClient } from 'mongodb'

import { StoreFailed } from '../../../../src/application/errors/store-failed'
import {
  failSearchRun,
  startSearchRun,
  succeedSearchRun,
  type StartedSearchRun
} from '../../../../src/domain/search-run'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import { createTimeWindow } from '../../../../src/domain/time-window'
import { MongoSearchRunRepository } from '../../../../src/infrastructure/mongodb/mongo-search-run-repository'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

const at = (iso: string): Date => new Date(iso)

function runOf(id: string, from: string, to: string): StartedSearchRun {
  return startSearchRun(id, createTimeWindow(at(from), at(to)), at(to), RunTrigger.Scheduled)
}

describe('MongoSearchRunRepository', () => {
  const db = useTestDatabase()
  let repository: MongoSearchRunRepository

  beforeAll(async () => {
    repository = new MongoSearchRunRepository(db())
    await repository.ensureIndexes()
    await repository.ensureIndexes()
  })

  it('stores a started run and replaces it when it finishes', async () => {
    const started = runOf('run-1', '2026-11-30T14:00:00Z', '2026-12-01T05:00:00Z')
    await repository.save(started)
    expect(await repository.findById('run-1')).toEqual(started)

    const finished = succeedSearchRun(started, { found: 5, taken: 3 }, at('2026-12-01T05:02:00Z'))
    await repository.save(finished)
    expect(await repository.findById('run-1')).toEqual(finished)
    expect(await db().collection('search_runs').countDocuments()).toBe(1)
  })

  it('keeps the error of a failed run', async () => {
    const failed = failSearchRun(
      runOf('run-2', '2026-12-01T05:00:00Z', '2026-12-01T14:00:00Z'),
      'Tavily: 503',
      { found: 0, taken: 0 },
      at('2026-12-01T14:01:00Z')
    )
    await repository.save(failed)
    expect(await repository.findById('run-2')).toEqual(failed)
  })

  it('finds no run that was not stored', async () => {
    expect(await repository.findById('missing')).toBeUndefined()
    expect(await repository.lastSuccessful()).toBeUndefined()
    expect(await repository.latest()).toBeUndefined()
  })

  it('finds the run that started last, whatever its outcome', async () => {
    const earlier = runOf('e', '2026-11-30T05:00:00Z', '2026-11-30T14:00:00Z')
    const later = failSearchRun(
      runOf('f', '2026-11-30T14:00:00Z', '2026-12-01T05:00:00Z'),
      'x',
      { found: 0, taken: 0 },
      at('2026-12-01T05:01:00Z')
    )
    await repository.save(later)
    await repository.save(earlier)
    expect(await repository.latest()).toEqual(later)
  })

  it('finds the successful run whose window ends last, past a later failed and a running one', async () => {
    const counts = { found: 1, taken: 1 }
    const older = succeedSearchRun(
      runOf('a', '2026-11-30T05:00:00Z', '2026-11-30T14:00:00Z'),
      counts,
      at('2026-11-30T14:01:00Z')
    )
    const last = succeedSearchRun(
      runOf('b', '2026-11-30T14:00:00Z', '2026-12-01T05:00:00Z'),
      counts,
      at('2026-12-01T05:01:00Z')
    )
    const failed = failSearchRun(
      runOf('c', '2026-12-01T05:00:00Z', '2026-12-01T14:00:00Z'),
      'x',
      counts,
      at('2026-12-01T14:01:00Z')
    )
    const running = runOf('d', '2026-12-01T05:00:00Z', '2026-12-02T05:00:00Z')
    for (const run of [last, failed, older, running]) {
      await repository.save(run)
    }
    expect(await repository.lastSuccessful()).toEqual(last)
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoSearchRunRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.lastSuccessful()).rejects.toThrow('the store failed to read the last successful search run')
    await expect(closed.findById('run-1')).rejects.toBeInstanceOf(StoreFailed)
    await expect(closed.latest()).rejects.toThrow('the store failed to read the latest search run')
  })
})
