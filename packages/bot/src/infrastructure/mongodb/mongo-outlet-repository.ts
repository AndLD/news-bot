import type { Collection, Db, UpdateFilter } from 'mongodb'

import type { OutletRepository } from '../../application/ports/outlet-repository'
import { FeedMissing, type FeedSearch, type KeptOutlet, type Outlet, type OutletState } from '../../domain/outlet'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The outlets the runs found in MongoDB (task 8.5): one document per outlet, unique by domain. */
export class MongoOutletRepository implements OutletRepository {
  private readonly outlets: Collection<Outlet>

  constructor(db: Db) {
    this.outlets = db.collection<Outlet>(CollectionName.Outlets)
  }

  /** Creates the unique index of the domains; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the outlets', () =>
      this.outlets.createIndexes([{ key: { domain: 1 }, name: 'domain', unique: true }])
    )
  }

  async all(): Promise<readonly Outlet[]> {
    return storeCall('read the outlets', () =>
      this.outlets.find({}, { sort: { domain: 1 }, projection: DOMAIN_PROJECTION }).toArray()
    )
  }

  async add(outlets: readonly Outlet[]): Promise<void> {
    if (outlets.length === 0) {
      return
    }
    await storeCall('store the outlets found', () =>
      this.outlets.bulkWrite(
        outlets.map((outlet) => ({
          updateOne: { filter: { domain: outlet.domain }, update: { $setOnInsert: { ...outlet } }, upsert: true }
        })),
        WRITE_OPTIONS
      )
    )
  }

  async updateKept(kept: readonly KeptOutlet[]): Promise<void> {
    if (kept.length === 0) {
      return
    }
    await storeCall('update how often the outlets were kept', () =>
      this.outlets.bulkWrite(
        kept.map(({ domain, runs, topics }) => ({
          updateOne: { filter: { domain }, update: { $set: { keptRuns: runs, topics: [...topics] } } }
        })),
        WRITE_OPTIONS
      )
    )
  }

  async save(outlet: Outlet): Promise<void> {
    await storeCall(`store the outlet ${outlet.domain}`, () =>
      this.outlets.replaceOne({ domain: outlet.domain }, { ...outlet }, { upsert: true, ...WRITE_OPTIONS })
    )
  }

  async remove(domains: readonly string[]): Promise<void> {
    await storeCall('remove outlets', () => this.outlets.deleteMany({ domain: { $in: [...domains] } }, WRITE_OPTIONS))
  }

  async setFeed(domain: string, change: FeedSearch | undefined, searchedAt: Date): Promise<void> {
    const update: UpdateFilter<Outlet> = { $set: { ...change, feedSearchedAt: searchedAt } }
    if (change !== undefined) {
      update.$unset = 'feedUrl' in change ? { feedMissing: '' } : { feedUrl: '' }
    }
    await storeCall(`record the feed of the outlet ${domain}`, () =>
      this.outlets.updateOne(
        { domain, feedByHand: { $ne: true }, feedMissing: { $ne: FeedMissing.Removed } },
        update,
        WRITE_OPTIONS
      )
    )
  }

  async setState(domain: string, state: OutletState): Promise<boolean> {
    const result = await storeCall(`switch the outlet ${domain}`, () =>
      this.outlets.updateOne({ domain }, { $set: { state, switchedByHand: true } }, WRITE_OPTIONS)
    )
    return result.matchedCount > 0
  }
}
