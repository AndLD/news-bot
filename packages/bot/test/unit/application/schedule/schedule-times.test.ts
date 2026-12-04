import { ScheduleTimes } from '../../../../src/application/schedule/schedule-times'
import { TimesSource } from '../../../../src/domain/schedule-times'
import { MemoryScheduleTimes, RecordingScheduleTarget } from '../../../support/fakes/memory-schedule-times'

const ENVIRONMENT = ['07:00', '16:00']

describe('the times of the schedule', () => {
  const build = (
    stored?: readonly string[]
  ): { times: ScheduleTimes; store: MemoryScheduleTimes; schedule: RecordingScheduleTarget } => {
    const store = new MemoryScheduleTimes(stored)
    const schedule = new RecordingScheduleTarget()
    return { times: new ScheduleTimes({ store, defaults: ENVIRONMENT, schedule }), store, schedule }
  }

  it('are those of the environment while none are stored', async () => {
    const { times } = build()
    expect(await times.current()).toEqual({ times: ENVIRONMENT, source: TimesSource.Environment })
  })

  it('are the stored ones, which take precedence over the environment', async () => {
    const { times } = build(['09:30'])
    expect(await times.current()).toEqual({ times: ['09:30'], source: TimesSource.AdminBot })
  })

  it('arm the times in force at the start', async () => {
    const { times, schedule } = build(['09:30'])
    expect(await times.load()).toEqual({ times: ['09:30'], source: TimesSource.AdminBot })
    expect(schedule.armed).toEqual([['09:30']])
  })

  it('stores new times and arms them at once', async () => {
    const { times, store, schedule } = build()
    expect(await times.set('16:30,08:15')).toEqual({
      changed: true,
      inForce: { times: ['08:15', '16:30'], source: TimesSource.AdminBot }
    })
    expect(store.times).toEqual(['08:15', '16:30'])
    expect(schedule.armed).toEqual([['08:15', '16:30']])
  })

  it('change nothing when a part is not a time of day', async () => {
    const { times, store, schedule } = build(['09:30'])
    expect(await times.set('09:00,9h')).toEqual({ changed: false, wrong: '9h' })
    expect(store.times).toEqual(['09:30'])
    expect(schedule.armed).toEqual([])
  })

  it('arm nothing when the store cannot keep them', async () => {
    const { times, store, schedule } = build()
    store.down = true
    await expect(times.set('09:00')).rejects.toThrow('the store is down')
    expect(schedule.armed).toEqual([])
  })

  it('are those of the environment again after a reset, which says whether stored times were dropped', async () => {
    const { times, store, schedule } = build(['09:30'])
    expect(await times.reset()).toEqual({
      inForce: { times: ENVIRONMENT, source: TimesSource.Environment },
      dropped: true
    })
    expect(store.times).toBeUndefined()
    expect(schedule.armed).toEqual([ENVIRONMENT])
    expect((await times.reset()).dropped).toBe(false)
  })
})
