import type { ScheduleTimesRepository } from '../../../src/application/ports/schedule-times-repository'
import type { ScheduleTarget } from '../../../src/application/schedule/schedule-times'

/** The stored times of the schedule in memory; a store that is down fails every call. */
export class MemoryScheduleTimes implements ScheduleTimesRepository {
  down = false
  constructor(public times?: readonly string[]) {}

  read(): Promise<readonly string[] | undefined> {
    return this.call(() => this.times)
  }

  save(times: readonly string[]): Promise<void> {
    return this.call(() => {
      this.times = times
    })
  }

  clear(): Promise<boolean> {
    return this.call(() => {
      const had = this.times !== undefined
      this.times = undefined
      return had
    })
  }

  private call<T>(body: () => T): Promise<T> {
    return this.down ? Promise.reject(new Error('the store is down')) : Promise.resolve(body())
  }
}

/** A schedule that records every list of times it was given to arm. */
export class RecordingScheduleTarget implements ScheduleTarget {
  readonly armed: (readonly string[])[] = []

  reschedule(times: readonly string[]): void {
    this.armed.push(times)
  }
}
