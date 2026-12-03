import { ScheduleState } from '../../domain/schedule-state'
import type { ScheduleStateRepository } from '../ports/schedule-state-repository'

/** Whether a pause or a resume changed the state, or found the schedule already in it. */
export const SwitchOutcome = {
  Changed: 'changed',
  Unchanged: 'unchanged'
} as const
export type SwitchOutcome = (typeof SwitchOutcome)[keyof typeof SwitchOutcome]

/**
 * The switch of the scheduled search runs (task 6.5): an administrator pauses and resumes them, and the state is kept in the store, so a restart
 * keeps it. A pause stops no run that is already working, and the retention deletion does not read it.
 */
export class ScheduleSwitch {
  constructor(private readonly store: ScheduleStateRepository) {}

  async isPaused(): Promise<boolean> {
    return (await this.store.read()) === ScheduleState.Paused
  }

  pause(): Promise<SwitchOutcome> {
    return this.switchTo(ScheduleState.Paused)
  }

  resume(): Promise<SwitchOutcome> {
    return this.switchTo(ScheduleState.Running)
  }

  private async switchTo(state: ScheduleState): Promise<SwitchOutcome> {
    if ((await this.store.read()) === state) {
      return SwitchOutcome.Unchanged
    }
    await this.store.save(state)
    return SwitchOutcome.Changed
  }
}
