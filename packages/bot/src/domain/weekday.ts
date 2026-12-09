import { POST_TIME_ZONE } from './post-time-zone'

/** The days of the week, as the owner-edited files name them (task 8.9). */
export const Weekday = {
  Monday: 'mon',
  Tuesday: 'tue',
  Wednesday: 'wed',
  Thursday: 'thu',
  Friday: 'fri',
  Saturday: 'sat',
  Sunday: 'sun'
} as const
export type Weekday = (typeof Weekday)[keyof typeof Weekday]

const SHORT_NAME = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: POST_TIME_ZONE })

/** The day of the week of `at` in Kyiv time. */
export function weekdayOf(at: Date): Weekday {
  return SHORT_NAME.format(at).toLowerCase() as Weekday
}
