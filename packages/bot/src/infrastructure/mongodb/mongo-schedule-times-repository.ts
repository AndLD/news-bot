import type { Collection, Db } from 'mongodb'

import type { ScheduleTimesRepository } from '../../application/ports/schedule-times-repository'
import { areScheduleTimes } from '../../domain/schedule-times'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The id of the document of the times in the settings. */
const TIMES_SETTING = 'schedule-times'

interface TimesSetting {
  readonly id: typeof TIMES_SETTING
  readonly times: readonly string[]
}

/**
 * The times of the schedule in MongoDB: one document of the settings, beside the switch of the schedule, whose repository creates the index of
 * the settings; stored times it cannot arm read as none.
 */
export class MongoScheduleTimesRepository implements ScheduleTimesRepository {
  private readonly settings: Collection<TimesSetting>

  constructor(db: Db) {
    this.settings = db.collection<TimesSetting>(CollectionName.Settings)
  }

  async read(): Promise<readonly string[] | undefined> {
    const setting = await storeCall('read the times of the schedule', () =>
      this.settings.findOne({ id: TIMES_SETTING }, { projection: DOMAIN_PROJECTION })
    )
    return areScheduleTimes(setting?.times) ? setting.times : undefined
  }

  async save(times: readonly string[]): Promise<void> {
    await storeCall('save the times of the schedule', () =>
      this.settings.replaceOne({ id: TIMES_SETTING }, { id: TIMES_SETTING, times }, { ...WRITE_OPTIONS, upsert: true })
    )
  }

  async clear(): Promise<boolean> {
    const result = await storeCall('drop the times of the schedule', () =>
      this.settings.deleteOne({ id: TIMES_SETTING }, WRITE_OPTIONS)
    )
    return result.deletedCount > 0
  }
}
