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

  it('stores the errors of a run without the secrets in them', async () => {
    const address = 'https://api.telegram.org/bot123456789:AAmade-up-token-for-tests-00000000/getMe'
    const failed = failSearchRun(
      runOf('run-secret', '2026-11-01T05:00:00Z', '2026-11-01T14:00:00Z'),
      `request to ${address} failed`,
      { found: 0, taken: 0 },
      at('2026-11-01T14:01:00Z'),
      [{ sourceId: 'tavily', reason: address }],
      { filled: [], failed: [{ itemId: 'rates', reason: address }] }
    )

    await repository.save(failed)

    const stored = await db().collection('search_runs').findOne({ id: 'run-secret' })
    expect(JSON.stringify(stored)).not.toContain('AAmade-up-token')
    expect(stored).toMatchObject({ failedSources: [{ sourceId: 'tavily' }], failedFixedItems: [{ itemId: 'rates' }] })
    await db().collection('search_runs').deleteOne({ id: 'run-secret' })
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

  describe('the scheduled runs that failed one after another (task 6.16)', () => {
    const save = async (
      id: string,
      startedAt: string,
      outcome: 'succeeded' | 'failed' | 'working',
      trigger: RunTrigger = RunTrigger.Scheduled
    ): Promise<void> => {
      const started = startSearchRun(
        id,
        createTimeWindow(at('2026-11-01T00:00:00Z'), at(startedAt)),
        at(startedAt),
        trigger
      )
      const counts = { found: 0, taken: 0 }
      await repository.save(
        outcome === 'working'
          ? started
          : outcome === 'failed'
            ? failSearchRun(started, 'Gemini: 503', counts, at(startedAt))
            : succeedSearchRun(started, counts, at(startedAt))
      )
    }

    it('are the ones since the last run that succeeded, before the given moment', async () => {
      await save('old', '2026-12-01T05:00:00Z', 'failed')
      await save('ok', '2026-12-01T14:00:00Z', 'succeeded')
      await save('f1', '2026-12-02T05:00:00Z', 'failed')
      await save('manual', '2026-12-02T10:00:00Z', 'failed', RunTrigger.Manual)
      await save('cut', '2026-12-02T11:00:00Z', 'working')
      await save('f2', '2026-12-02T14:00:00Z', 'failed')
      await save('later', '2026-12-03T05:00:00Z', 'failed')

      expect(await repository.failedScheduledInARow(at('2026-12-03T05:00:00Z'))).toBe(2)
      expect(await repository.failedScheduledInARow(at('2026-12-01T14:00:00Z'))).toBe(1)
      expect(await repository.failedScheduledInARow(at('2026-12-02T05:00:00Z'))).toBe(0)
    })

    it('are all the failed ones while no run has succeeded, and none after a manual run that succeeded', async () => {
      await save('f1', '2026-12-01T05:00:00Z', 'failed')
      await save('f2', '2026-12-01T14:00:00Z', 'failed')
      expect(await repository.failedScheduledInARow(at('2026-12-02T05:00:00Z'))).toBe(2)

      await save('manual', '2026-12-02T00:00:00Z', 'succeeded', RunTrigger.Manual)
      expect(await repository.failedScheduledInARow(at('2026-12-02T05:00:00Z'))).toBe(0)
    })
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
