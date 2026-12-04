import type { Collection, Db } from 'mongodb'

import type { SourceSwitchRepository } from '../../application/ports/source-switch-repository'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The prefix of the ids of the switches of the sources in the settings: `source:tavily`. */
const SOURCE_SETTING_PREFIX = 'source:'

interface SourceSetting {
  readonly id: string
  readonly enabled: boolean
}

/**
 * The switches of the sources in MongoDB (task 8.1): one document of the settings for each switched source, beside the schedule's, whose
 * repository creates the index of the settings; a document whose state is not a boolean reads as no switch.
 */
export class MongoSourceSwitchRepository implements SourceSwitchRepository {
  private readonly settings: Collection<SourceSetting>

  constructor(db: Db) {
    this.settings = db.collection<SourceSetting>(CollectionName.Settings)
  }

  async read(): Promise<ReadonlyMap<string, boolean>> {
    const settings = await storeCall('read the switches of the sources', () =>
      this.settings.find({ id: { $regex: `^${SOURCE_SETTING_PREFIX}` } }, { projection: DOMAIN_PROJECTION }).toArray()
    )
    const switches = new Map<string, boolean>()
    for (const setting of settings) {
      if (typeof setting.enabled === 'boolean') {
        switches.set(setting.id.slice(SOURCE_SETTING_PREFIX.length), setting.enabled)
      }
    }
    return switches
  }

  async save(sourceId: string, enabled: boolean): Promise<void> {
    const id = `${SOURCE_SETTING_PREFIX}${sourceId}`
    await storeCall(`save the switch of the source ${sourceId}`, () =>
      this.settings.replaceOne({ id }, { id, enabled }, { ...WRITE_OPTIONS, upsert: true })
    )
  }

  async clear(sourceId: string): Promise<boolean> {
    const result = await storeCall(`drop the switch of the source ${sourceId}`, () =>
      this.settings.deleteOne({ id: `${SOURCE_SETTING_PREFIX}${sourceId}` }, WRITE_OPTIONS)
    )
    return result.deletedCount > 0
  }
}
