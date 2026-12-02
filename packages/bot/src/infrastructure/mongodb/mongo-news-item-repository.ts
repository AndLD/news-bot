import { MongoBulkWriteError, type Collection, type Db } from 'mongodb'

import type { NewsItemRepository } from '../../application/ports/news-item-repository'
import type { NewsItem } from '../../domain/news-item'
import { normalizeLink } from '../../domain/normalize-link'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** A news item as stored: the item's own fields and its normalized link, unique in the collection. */
type NewsItemDocument = NewsItem & { readonly normalizedLink: string }

const DUPLICATE_KEY = 11000
const UNIQUE_LINK_INDEX = 'unique_link'
const ITEM_PROJECTION = { ...DOMAIN_PROJECTION, normalizedLink: 0 } as const

/** The news items in MongoDB: one document per item, with a unique `id` and a unique normalized link. */
export class MongoNewsItemRepository implements NewsItemRepository {
  private readonly items: Collection<NewsItemDocument>

  constructor(db: Db) {
    this.items = db.collection<NewsItemDocument>(CollectionName.NewsItems)
  }

  /** Creates the indexes the queries and the uniqueness of a link need; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the news items', () =>
      this.items.createIndexes([
        { key: { id: 1 }, name: 'unique_id', unique: true },
        { key: { normalizedLink: 1 }, name: UNIQUE_LINK_INDEX, unique: true },
        { key: { runId: 1 }, name: 'run' },
        { key: { publishedAt: 1 }, name: 'published_at' }
      ])
    )
  }

  async addNew(items: readonly NewsItem[]): Promise<readonly NewsItem[]> {
    if (items.length === 0) {
      return []
    }
    const documents = items.map((item) => ({ ...item, normalizedLink: normalizeLink(item.link) }))
    const refused = await storeCall('store the news items', async () => {
      try {
        await this.items.insertMany(documents, { ...WRITE_OPTIONS, ordered: false })
        return new Set<number>()
      } catch (error) {
        return refusedAsStoredLinks(error)
      }
    })
    return items.filter((_item, index) => !refused.has(index))
  }

  async storedLinks(normalizedLinks: readonly string[]): Promise<ReadonlySet<string>> {
    if (normalizedLinks.length === 0) {
      return new Set()
    }
    const stored = await storeCall('read the stored links', () =>
      this.items
        .find<{ normalizedLink: string }>(
          { normalizedLink: { $in: [...normalizedLinks] } },
          { projection: { _id: 0, normalizedLink: 1 } }
        )
        .toArray()
    )
    return new Set(stored.map((document) => document.normalizedLink))
  }

  async saveStates(items: readonly NewsItem[]): Promise<void> {
    if (items.length === 0) {
      return
    }
    await storeCall('save the states of the news items', () =>
      this.items.bulkWrite(
        items.map((item) => ({ updateOne: { filter: { id: item.id }, update: { $set: { state: item.state } } } }))
      )
    )
  }

  async ofRun(runId: string): Promise<readonly NewsItem[]> {
    return storeCall(`read the news items of the run ${runId}`, () =>
      this.items.find<NewsItem>({ runId }, { sort: { _id: 1 }, projection: ITEM_PROJECTION }).toArray()
    )
  }

  async publishedSince(since: Date): Promise<readonly NewsItem[]> {
    return storeCall('read the recent news items', () =>
      this.items
        .find<NewsItem>(
          { publishedAt: { $gte: since } },
          { sort: { publishedAt: 1, _id: 1 }, projection: ITEM_PROJECTION }
        )
        .toArray()
    )
  }
}

/** The indexes of the items refused because their link is stored; any other failure is thrown again. */
function refusedAsStoredLinks(error: unknown): Set<number> {
  const writeErrors = error instanceof MongoBulkWriteError ? [error.writeErrors].flat() : []
  const isStoredLink = (writeError: { code: number; errmsg?: string }): boolean =>
    writeError.code === DUPLICATE_KEY && String(writeError.errmsg).includes(UNIQUE_LINK_INDEX)
  if (writeErrors.length === 0 || !writeErrors.every(isStoredLink)) {
    throw error
  }
  return new Set(writeErrors.map((writeError) => writeError.index))
}
