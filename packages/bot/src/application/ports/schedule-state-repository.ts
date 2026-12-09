import type { ScheduleState } from '../../domain/schedule-state'

/** The stored switch of the schedule, kept across restarts; a failure of the store is a `StoreFailed`. */
export interface ScheduleStateRepository {
  /** The stored state, or running when none was ever stored. */
  read(): Promise<ScheduleState>
  save(state: ScheduleState): Promise<void>
}
