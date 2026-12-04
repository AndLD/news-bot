/** The times of the schedule an administrator set, kept across restarts; a failure of the store is a `StoreFailed`. */
export interface ScheduleTimesRepository {
  /** The stored times, or undefined when none are stored. */
  read(): Promise<readonly string[] | undefined>
  save(times: readonly string[]): Promise<void>
  /** Drops the stored times; true when there were some. */
  clear(): Promise<boolean>
}
