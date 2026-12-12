import { POST_TIME_ZONE } from './post-time-zone.js'
import { dateTextOf, weekdayNameOf } from './render-post.js'
import { TemplatePlaceholder } from './template-placeholder.js'

/** The part of the day of a post in Kyiv time, as a prompt of the template names it (`{partOfDay}`, I-36). */
export const PartOfDay = {
  Morning: 'ранок',
  Day: 'день',
  Evening: 'вечір',
  Night: 'ніч'
} as const

export type PartOfDay = (typeof PartOfDay)[keyof typeof PartOfDay]

/** The hour, in Kyiv time, at which each part of the day starts, in order; the night runs to the morning. */
const PARTS_OF_DAY: readonly (readonly [number, PartOfDay])[] = [
  [5, PartOfDay.Morning],
  [12, PartOfDay.Day],
  [17, PartOfDay.Evening],
  [22, PartOfDay.Night]
]

/** The placeholders a prompt of the template may hold: the moment of the post, in Kyiv time (I-36). */
export const PROMPT_PLACEHOLDERS = [
  TemplatePlaceholder.Date,
  TemplatePlaceholder.Weekday,
  TemplatePlaceholder.Time,
  TemplatePlaceholder.PartOfDay
] as const

const HOUR_FORMAT = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: POST_TIME_ZONE })
const TIME_FORMAT = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: POST_TIME_ZONE })

/** The part of the day of a moment in Kyiv time: the morning from 05:00, the day from 12:00, the evening from 17:00, the night from 22:00. */
export function partOfDayOf(at: Date): PartOfDay {
  const hour = Number(HOUR_FORMAT.format(at))
  let part: PartOfDay = PartOfDay.Night
  for (const [start, name] of PARTS_OF_DAY) {
    if (hour >= start) {
      part = name
    }
  }
  return part
}

/**
 * A prompt of the template with its placeholders filled for a post of the moment `at` (I-36): the date, the weekday, the time and the part of the
 * day, in Kyiv time. The template's validation allows no other placeholder in a prompt, so none is left.
 */
export function fillPrompt(prompt: string, at: Date): string {
  const values: Record<(typeof PROMPT_PLACEHOLDERS)[number], string> = {
    [TemplatePlaceholder.Date]: dateTextOf(at),
    [TemplatePlaceholder.Weekday]: weekdayNameOf(at),
    [TemplatePlaceholder.Time]: TIME_FORMAT.format(at),
    [TemplatePlaceholder.PartOfDay]: partOfDayOf(at)
  }
  return PROMPT_PLACEHOLDERS.reduce((filled, name) => filled.replaceAll(`{${name}}`, values[name]), prompt)
}
