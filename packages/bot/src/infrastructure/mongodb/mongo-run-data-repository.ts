import { WriteConcern, type ClientSession, type Collection, type Db, type TransactionOptions } from 'mongodb'

import type {
  ErasedRun,
  RunDataRepository,
  RunIdPlace,
  StoredRunData
} from '../../application/ports/run-data-repository'
import type { CandidateRecord } from '../../domain/candidate-record'
import type { Outlet, OutletsOfRun, OutletsWithoutRun } from '../../domain/outlet'
import type { Post } from '../../domain/post'
import { CollectionName, RUN_ID_FIELD } from './collection-name'
import { keptHostsOf } from './mongo-candidate-repository'
import { DOMAIN_PROJECTION, storeCall } from './store-call'

/** Every read of the transaction sees one state of the store, and its end is kept by most members of the replica set. */
const TRANSACTION_OPTIONS: TransactionOptions = {
  readConcern: { level: 'snapshot' },
  writeConcern: new WriteConcern('majority'),
  readPreference: 'primary'
}

/** The collections that hold the id of a run, each with its field. */
const RUN_ID_PLACES = Object.entries(RUN_ID_FIELD).flatMap(([collection, field]) =>
  field === undefined ? [] : [{ collection: collection as CollectionName, field }]
)

function noDocuments(): Record<CollectionName, number> {
  return Object.fromEntries(Object.values(CollectionName).map((name) => [name, 0])) as Record<CollectionName, number>
}

/**
 * Everything MongoDB holds of one search run (task 6.17), by the fields of `RUN_ID_FIELD`. The deletion is a transaction, which MongoDB has
 * only on a replica set, as Atlas is: on a standalone server it fails and deletes nothing.
 */
export class MongoRunDataRepository implements RunDataRepository {
  private readonly posts: Collection<Post>
  private readonly candidates: Collection<CandidateRecord>
  private readonly outlets: Collection<Outlet>

  constructor(private readonly db: Db) {
    this.posts = db.collection<Post>(CollectionName.Posts)
    this.candidates = db.collection<CandidateRecord>(CollectionName.Candidates)
    this.outlets = db.collection<Outlet>(CollectionName.Outlets)
  }

  async read(runId: string): Promise<StoredRunData> {
    return storeCall(`read the data of the search run ${runId}`, async () => ({
      posts: await this.posts.find({ runId }, { sort: { composedAt: 1 }, projection: DOMAIN_PROJECTION }).toArray(),
      newsItems: await this.db.collection(CollectionName.NewsItems).countDocuments({ runId }),
      candidates: await this.candidates.countDocuments({ runId }),
      outlets: await this.outletsOf(runId)
    }))
  }

  async erase(runId: string, withoutRun: (outlets: OutletsOfRun) => OutletsWithoutRun): Promise<ErasedRun> {
    // The driver calls the callback again after a conflict with another write, so it starts from the store each time
    return storeCall(`delete the data of the search run ${runId}`, () =>
      this.db.client.withSession((session) =>
        session.withTransaction(async () => {
          const outlets = withoutRun(await this.outletsOf(runId, session))
          const deleted = noDocuments()
          for (const { collection, field } of RUN_ID_PLACES) {
            if (collection !== CollectionName.Outlets) {
              const result = await this.db.collection(collection).deleteMany({ [field]: runId }, { session })
              deleted[collection] = result.deletedCount
            }
          }
          await this.changeOutlets(runId, outlets, session)
          return {
            posts: deleted[CollectionName.Posts],
            newsItems: deleted[CollectionName.NewsItems],
            candidates: deleted[CollectionName.Candidates],
            outlets
          }
        }, TRANSACTION_OPTIONS)
      )
    )
  }

  async placesOf(runId: string): Promise<readonly RunIdPlace[]> {
    return storeCall(`look for the id of the search run ${runId}`, async () => {
      const places: RunIdPlace[] = []
      for (const { collection, field } of RUN_ID_PLACES) {
        const documents = await this.db.collection(collection).countDocuments({ [field]: runId })
        if (documents > 0) {
          places.push({ collection, documents })
        }
      }
      return places
    })
  }

  private async outletsOf(runId: string, session?: ClientSession): Promise<OutletsOfRun> {
    return {
      stored: await this.outlets.find({}, { sort: { domain: 1 }, projection: DOMAIN_PROJECTION, session }).toArray(),
      kept: await keptHostsOf(this.candidates, undefined, session),
      keptByOthers: await keptHostsOf(this.candidates, runId, session)
    }
  }

  private async changeOutlets(
    runId: string,
    { removed, counted }: OutletsWithoutRun,
    session: ClientSession
  ): Promise<void> {
    await this.outlets.deleteMany({ domain: { $in: [...removed] }, addedByRun: runId }, { session })
    for (const { domain, runs, topics } of counted) {
      await this.outlets.updateOne({ domain }, { $set: { keptRuns: runs, topics: [...topics] } }, { session })
    }
    await this.outlets.updateMany({ addedByRun: runId }, { $unset: { addedByRun: '' } }, { session })
  }
}
