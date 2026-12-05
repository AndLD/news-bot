import { MongoClient } from 'mongodb'

import { RecordCandidates } from '../../../../src/application/search/record-candidates'
import { CandidateFate } from '../../../../src/domain/candidate-fate'
import type { CandidateJudgement, CandidateRecord } from '../../../../src/domain/candidate-record'
import { MongoCandidateRepository } from '../../../../src/infrastructure/mongodb/mongo-candidate-repository'
import { aCandidateRecord } from '../../../support/builders/candidate-record'
import { connectionString, useTestDatabase, workerDatabaseName } from '../../support/test-database'

const economy = { topicId: 'economy' }
const kyiv = { topicId: 'local', partId: 'kyiv' }
const NOW = new Date('2026-12-31T10:00:00Z')

describe('MongoCandidateRepository', () => {
  const db = useTestDatabase()
  let repository: MongoCandidateRepository

  beforeAll(async () => {
    repository = new MongoCandidateRepository(db())
    await repository.ensureIndexes()
    await repository.ensureIndexes()
  })

  it('stores the records of a run in their own collection and reads them back in the order the run found them', async () => {
    const records = [
      aCandidateRecord(1, kyiv, { fate: CandidateFate.Excluded, group: 'crime' }),
      aCandidateRecord(0, economy, { fate: CandidateFate.Taken, placement: kyiv, importance: 4 }),
      aCandidateRecord(2, economy, { fate: CandidateFate.SameLink })
    ]
    await repository.addMany(records)
    await repository.addMany([aCandidateRecord(0, economy, undefined, { runId: 'run-2' })])
    await repository.addMany([])

    expect(await repository.ofRun('run-1')).toEqual([records[1], records[0], records[2]])
    expect(await repository.ofRun('missing')).toEqual([])
    expect(await db().collection('candidates').countDocuments()).toBe(4)
    expect(await db().collection('news_items').countDocuments()).toBe(0)
  })

  it('gives the hosts of the kept candidates with the runs that kept one and their topics, the others left out (task 8.5)', async () => {
    const kept = (runId: string, source: string, fate: CandidateFate, placement = economy): CandidateRecord =>
      aCandidateRecord(0, economy, { fate, placement, importance: 3 } as CandidateJudgement, { runId, source })
    await repository.addMany([
      kept('run-1', 'nv.ua', CandidateFate.Kept),
      kept('run-1', 'nv.ua', CandidateFate.Taken, kyiv),
      kept('run-2', 'nv.ua', CandidateFate.SameEvent),
      kept('run-2', 'www.unian.ua', CandidateFate.Taken),
      aCandidateRecord(1, economy, { fate: CandidateFate.OutOfScope }, { runId: 'run-3', source: 'rt.com' }),
      aCandidateRecord(
        2,
        economy,
        { fate: CandidateFate.Excluded, group: 'crime' },
        { runId: 'run-3', source: 'nv.ua' }
      )
    ])

    const hosts = await repository.keptHosts()

    expect(hosts.map(({ domain, runIds, topics }) => [domain, [...runIds].sort(), [...topics].sort()])).toEqual([
      ['nv.ua', ['run-1', 'run-2'], ['economy', 'local/kyiv']],
      ['www.unian.ua', ['run-2'], ['economy']]
    ])
  })

  describe('the clean-up of old records', () => {
    const old = aCandidateRecord(0, economy, undefined, { runId: 'old', recordedAt: new Date('2026-11-20T10:00:00Z') })
    const recent = aCandidateRecord(0, economy, undefined, {
      runId: 'recent',
      recordedAt: new Date('2026-12-20T10:00:00Z')
    })
    const fresh = [aCandidateRecord(0, kyiv, undefined, { runId: 'fresh', recordedAt: NOW })]
    const recorder = (cleanupDays: number | undefined): RecordCandidates =>
      new RecordCandidates({
        store: repository,
        clock: { now: () => NOW },
        log: { info: () => undefined, warn: () => undefined },
        recording: true,
        cleanupDays
      })

    beforeEach(async () => {
      await repository.addMany([old, recent])
    })

    it('deletes the records older than the clean-up age when it is on', async () => {
      await recorder(30).record('fresh', fresh)

      expect(await repository.ofRun('old')).toEqual([])
      expect(await repository.ofRun('recent')).toEqual([recent])
      expect(await repository.ofRun('fresh')).toEqual(fresh)
    })

    it('deletes none when it is off', async () => {
      await recorder(undefined).record('fresh', fresh)

      expect(await repository.ofRun('old')).toEqual([old])
      expect(await repository.ofRun('recent')).toEqual([recent])
    })
  })

  it('names the operation when the store fails', async () => {
    const client = await MongoClient.connect(connectionString(), { directConnection: true })
    const closed = new MongoCandidateRepository(client.db(workerDatabaseName()))
    await client.close()
    await expect(closed.ofRun('run-1')).rejects.toThrow(
      'the store failed to read the candidates of the search run run-1'
    )
    await expect(closed.addMany([aCandidateRecord(0, economy)])).rejects.toThrow(
      'the store failed to store the candidates of a search run'
    )
    await expect(closed.deleteRecordedBefore(NOW)).rejects.toThrow('the store failed to delete the old candidates')
  })
})
