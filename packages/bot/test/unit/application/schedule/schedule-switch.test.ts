import type { ScheduleStateRepository } from '../../../../src/application/ports/schedule-state-repository'
import { ScheduleSwitch, SwitchOutcome } from '../../../../src/application/schedule/schedule-switch'
import { ScheduleState } from '../../../../src/domain/schedule-state'

class MemoryScheduleState implements ScheduleStateRepository {
  saves = 0
  constructor(public state: ScheduleState = ScheduleState.Running) {}
  read(): Promise<ScheduleState> {
    return Promise.resolve(this.state)
  }
  save(state: ScheduleState): Promise<void> {
    this.saves++
    this.state = state
    return Promise.resolve()
  }
}

describe('the switch of the schedule', () => {
  it('is running until it is paused', async () => {
    const switcher = new ScheduleSwitch(new MemoryScheduleState())
    expect(await switcher.isPaused()).toBe(false)
  })

  it('pauses a running schedule and stores the pause', async () => {
    const store = new MemoryScheduleState()
    const switcher = new ScheduleSwitch(store)

    expect(await switcher.pause()).toBe(SwitchOutcome.Changed)
    expect(store.state).toBe(ScheduleState.Paused)
    expect(await switcher.isPaused()).toBe(true)
  })

  it('resumes a paused schedule', async () => {
    const store = new MemoryScheduleState(ScheduleState.Paused)
    const switcher = new ScheduleSwitch(store)

    expect(await switcher.resume()).toBe(SwitchOutcome.Changed)
    expect(store.state).toBe(ScheduleState.Running)
  })

  it('says a repeated pause or resume changes nothing, and stores nothing', async () => {
    const paused = new MemoryScheduleState(ScheduleState.Paused)
    const running = new MemoryScheduleState(ScheduleState.Running)

    expect(await new ScheduleSwitch(paused).pause()).toBe(SwitchOutcome.Unchanged)
    expect(await new ScheduleSwitch(running).resume()).toBe(SwitchOutcome.Unchanged)
    expect(paused.saves + running.saves).toBe(0)
  })
})
