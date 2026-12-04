import type { Collection, Db } from 'mongodb'

import type { CandidateRepository } from '../../application/ports/candidate-repository'
import type { CandidateRecord } from '../../domain/candidate-record'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The candidates of the search runs in MongoDB: one document per candidate of a run (issue I-11). */
export class MongoCandidateRepository implements CandidateRepository {
  private readonly candidates: Collection<CandidateRecord>

  constructor(db: Db) {
    this.candidates = db.collection<CandidateRecord>(CollectionName.Candidates)
  }

  /** Creates the indexes the queries and the clean-up need; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the candidates', () =>
      this.candidates.createIndexes([
        { key: { runId: 1, index: 1 }, name: 'run' },
        { key: { recordedAt: 1 }, name: 'recorded_at' }
      ])
    )
  }

  async addMany(records: readonly CandidateRecord[]): Promise<void> {
    if (records.length === 0) {
      return
    }
    // insertMany adds an _id to the documents it is given, so it gets copies
    await storeCall('store the candidates of a search run', () =>
      this.candidates.insertMany(
        records.map((record) => ({ ...record })),
        WRITE_OPTIONS
      )
    )
  }

  async ofRun(runId: string): Promise<readonly CandidateRecord[]> {
    return storeCall(`read the candidates of the search run ${runId}`, () =>
      this.candidates.find({ runId }, { sort: { index: 1 }, projection: DOMAIN_PROJECTION }).toArray()
    )
  }

  async deleteRecordedBefore(cutoff: Date): Promise<number> {
    const result = await storeCall('delete the old candidates', () =>
      this.candidates.deleteMany({ recordedAt: { $lt: cutoff } })
    )
    return result.deletedCount
  }
}
