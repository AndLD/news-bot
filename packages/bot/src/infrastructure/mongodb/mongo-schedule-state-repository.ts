import type { Collection, Db } from 'mongodb'

import type { ScheduleStateRepository } from '../../application/ports/schedule-state-repository'
import { ScheduleState } from '../../domain/schedule-state'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The id of the one document of the schedule in the settings. */
const SCHEDULE_SETTING = 'schedule'

interface ScheduleSetting {
  readonly id: typeof SCHEDULE_SETTING
  readonly state: ScheduleState
}

/** The switch of the schedule in MongoDB: one document of the settings; a state it does not know reads as running. */
export class MongoScheduleStateRepository implements ScheduleStateRepository {
  private readonly settings: Collection<ScheduleSetting>

  constructor(db: Db) {
    this.settings = db.collection<ScheduleSetting>(CollectionName.Settings)
  }

  /** Creates the index that keeps one document of the schedule; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the settings', () =>
      this.settings.createIndexes([{ key: { id: 1 }, name: 'unique_id', unique: true }])
    )
  }

  async read(): Promise<ScheduleState> {
    const setting = await storeCall('read the state of the schedule', () =>
      this.settings.findOne({ id: SCHEDULE_SETTING }, { projection: DOMAIN_PROJECTION })
    )
    return setting?.state === ScheduleState.Paused ? ScheduleState.Paused : ScheduleState.Running
  }

  async save(state: ScheduleState): Promise<void> {
    await storeCall(`save the state of the schedule as ${state}`, () =>
      this.settings.replaceOne(
        { id: SCHEDULE_SETTING },
        { id: SCHEDULE_SETTING, state },
        { ...WRITE_OPTIONS, upsert: true }
      )
    )
  }
}
