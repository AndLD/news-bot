/** A time of day as the schedule reads it: `HH:MM`, in Kyiv time. */
export const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/

/** Where the times of the schedule in force come from: an administrator set them, or `SEARCH_SCHEDULE` of the environment does. */
export const TimesSource = {
  AdminBot: 'admin-bot',
  Environment: 'environment'
} as const
export type TimesSource = (typeof TimesSource)[keyof typeof TimesSource]

/** The parsed times, or the first part that is not a time of day (an empty one when no time is given). */
export type ParsedTimes =
  { readonly valid: true; readonly times: readonly string[] } | { readonly valid: false; readonly wrong: string }

/**
 * Parses the times an administrator writes (task 6.9): one or more times of day `HH:MM`, separated by commas, as `SEARCH_SCHEDULE` is; the
 * times are kept once each and in the order of the day.
 */
export function parseScheduleTimes(input: string): ParsedTimes {
  const parts = input
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  if (parts.length === 0) {
    return { valid: false, wrong: '' }
  }
  const wrong = parts.find((part) => !TIME_OF_DAY.test(part))
  if (wrong !== undefined) {
    return { valid: false, wrong }
  }
  return { valid: true, times: [...new Set(parts)].sort() }
}

/** Whether a stored value is a list of times the schedule can arm: a non-empty list of times of day. */
export function areScheduleTimes(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((time) => typeof time === 'string' && TIME_OF_DAY.test(time))
  )
}
