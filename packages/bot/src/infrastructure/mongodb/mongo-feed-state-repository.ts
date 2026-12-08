import type { Collection, Db } from 'mongodb'

import type { FeedStateRepository } from '../../application/ports/feed-state-repository'
import type { FeedState } from '../../domain/feed-state'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** How the feeds fared, in MongoDB (task 8.8): one document per feed, unique by its address. */
export class MongoFeedStateRepository implements FeedStateRepository {
  private readonly states: Collection<FeedState>

  constructor(db: Db) {
    this.states = db.collection<FeedState>(CollectionName.FeedStates)
  }

  /** Creates the unique index of the addresses; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the feed states', () =>
      this.states.createIndexes([{ key: { url: 1 }, name: 'url', unique: true }])
    )
  }

  async all(): Promise<readonly FeedState[]> {
    return storeCall('read the feed states', () => this.states.find({}, { projection: DOMAIN_PROJECTION }).toArray())
  }

  async answered(url: string, items: number, at: Date): Promise<void> {
    await this.update(url, { items, answeredAt: at })
  }

  async failed(url: string, reason: string, at: Date): Promise<void> {
    await this.update(url, { reason, failedAt: at })
  }

  private async update(url: string, fields: Partial<FeedState>): Promise<void> {
    await storeCall('record how a feed fared', () =>
      this.states.updateOne({ url }, { $set: fields }, { upsert: true, ...WRITE_OPTIONS })
    )
  }
}
