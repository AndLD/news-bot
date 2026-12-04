import { parseScheduleTimes, TimesSource } from '../../domain/schedule-times'
import type { ScheduleTimesRepository } from '../ports/schedule-times-repository'

/** The times of the schedule in force and where they come from. */
export interface TimesInForce {
  readonly times: readonly string[]
  readonly source: TimesSource
}

/** What a change of the times did: set them, or changed nothing because a part of the input is not a time of day. */
export type TimesChange =
  { readonly changed: true; readonly inForce: TimesInForce } | { readonly changed: false; readonly wrong: string }

/** What a reset did: the times in force after it, and whether there were stored times to drop. */
export interface TimesReset {
  readonly inForce: TimesInForce
  readonly dropped: boolean
}

/** The schedule that arms the times in force. */
export interface ScheduleTarget {
  reschedule(times: readonly string[]): void
}

export interface ScheduleTimesOptions {
  readonly store: ScheduleTimesRepository
  /** The times of `SEARCH_SCHEDULE`, in force while no times are stored. */
  readonly defaults: readonly string[]
  readonly schedule: ScheduleTarget
}

/**
 * The times of the scheduled search runs (task 6.9): an administrator sets them, and the stored times take precedence over `SEARCH_SCHEDULE`,
 * which is in force again after a reset. Every change is stored first and then armed in the schedule at once, without a restart.
 */
export class ScheduleTimes {
  constructor(private readonly options: ScheduleTimesOptions) {}

  async current(): Promise<TimesInForce> {
    const stored = await this.options.store.read()
    return stored === undefined
      ? { times: this.options.defaults, source: TimesSource.Environment }
      : { times: stored, source: TimesSource.AdminBot }
  }

  /** Arms the times in force at the start of the process; returns them. */
  async load(): Promise<TimesInForce> {
    const inForce = await this.current()
    this.options.schedule.reschedule(inForce.times)
    return inForce
  }

  async set(input: string): Promise<TimesChange> {
    const parsed = parseScheduleTimes(input)
    if (!parsed.valid) {
      return { changed: false, wrong: parsed.wrong }
    }
    await this.options.store.save(parsed.times)
    this.options.schedule.reschedule(parsed.times)
    return { changed: true, inForce: { times: parsed.times, source: TimesSource.AdminBot } }
  }

  async reset(): Promise<TimesReset> {
    const dropped = await this.options.store.clear()
    this.options.schedule.reschedule(this.options.defaults)
    return { inForce: { times: this.options.defaults, source: TimesSource.Environment }, dropped }
  }
}
