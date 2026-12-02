import { StatisticsPeriod } from './statistics'

/** The time zone whose midnight starts "today" for the administrators. */
export const STATISTICS_TIME_ZONE = 'Europe/Kyiv'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/** The offset of the zone from UTC at an instant, in milliseconds. */
function offsetAt(instant: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric'
  }).formatToParts(instant)
  const value = (type: string): number => Number(parts.find((part) => part.type === type)?.value)
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second')
  )
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000
}

/** The midnight that starts the day of `now` in the zone. */
export function startOfDay(now: Date, zone: string = STATISTICS_TIME_ZONE): Date {
  const local = new Date(now.getTime() + offsetAt(now, zone))
  const midnightAsUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  // The offset is read at the guess, so a day that began before a change of the clock is right too
  const guess = midnightAsUtc - offsetAt(now, zone)
  return new Date(midnightAsUtc - offsetAt(new Date(guess), zone))
}

/** Where each period of the statistics starts: today at midnight in Kyiv time, the last 7 and the last 30 days back from `now`. */
export function periodStarts(now: Date): Readonly<Record<StatisticsPeriod, Date>> {
  return {
    [StatisticsPeriod.Today]: startOfDay(now),
    [StatisticsPeriod.Last7Days]: new Date(now.getTime() - 7 * DAY_MS),
    [StatisticsPeriod.Last30Days]: new Date(now.getTime() - 30 * DAY_MS)
  }
}
