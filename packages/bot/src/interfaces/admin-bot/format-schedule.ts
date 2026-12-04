import type { TimesChange, TimesInForce, TimesReset } from '../../application/schedule/schedule-times'
import { TimesSource } from '../../domain/schedule-times'
import { AdminBotText } from './admin-bot-texts'

/** The most characters of a wrong time the answer repeats. */
const WRONG_LENGTH = 20

/** The answer to `/schedule` with no argument: the times in force, where they come from, whether the schedule is paused, and how to change them. */
export function formatSchedule(inForce: TimesInForce, paused: boolean): string {
  return [
    AdminBotText.ScheduleTimes(inForce.times.join(', ')),
    inForce.source === TimesSource.AdminBot ? AdminBotText.ScheduleFromAdminBot : AdminBotText.ScheduleFromEnvironment,
    paused ? AdminBotText.SchedulePaused : AdminBotText.ScheduleRunning,
    AdminBotText.ScheduleUsage
  ].join('\n')
}

/** The answer to `/schedule <times>`: the new times, or why nothing changed; a paused schedule is reminded. */
export function formatTimesChange(change: TimesChange, paused: boolean): string {
  if (!change.changed) {
    return change.wrong === ''
      ? AdminBotText.ScheduleNoTimes
      : AdminBotText.ScheduleWrongTime(change.wrong.slice(0, WRONG_LENGTH))
  }
  const set = AdminBotText.ScheduleSet(change.inForce.times.join(', '))
  return paused ? [set, AdminBotText.SchedulePaused].join('\n') : set
}

/** The answer to `/schedule reset`: the times of the environment file, now in force. */
export function formatTimesReset(reset: TimesReset): string {
  const times = reset.inForce.times.join(', ')
  return reset.dropped ? AdminBotText.ScheduleReset(times) : AdminBotText.ScheduleAlreadyFromEnvironment(times)
}
