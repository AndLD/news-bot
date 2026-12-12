import { z } from 'zod'
import {
  API_METHOD,
  FIELD_TYPE,
  FIXED_ITEM_KIND,
  HIGHLIGHT_KIND,
  MAX_SEARCH_QUERY_LENGTH,
  WEEKDAY
} from './configuration-terms.js'
import {
  fieldNamesOf,
  id,
  isDateFormat,
  refuseRepeats,
  text,
  variablesAreDates,
  withDatesOfExample
} from './schema-parts.js'

// The schema of a fixed item of a topic, the rules of 0.1.0's topics file (task 8.6 and 8.7). Objects are strict, so a misspelt field is
// named rather than ignored. The guards of a request at run time are the runner's (11.10); this checks what a save can know.

const fieldName = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'must be letters, digits and underscores, starting with a letter')
const whole = z.number().int('must be a whole number')

/** A text whose variables are all dates with a format, such as `{date:yyyyMMdd}`. */
const withDates = z.string().superRefine(variablesAreDates)

/** An address with its variables, which, once they are replaced, is HTTPS. */
const address = withDates.superRefine((value, context) => {
  if (!URL.canParse(withDatesOfExample(value)) || new URL(withDatesOfExample(value)).protocol !== 'https:') {
    context.addIssue({ code: 'custom', message: 'must be an HTTPS address' })
  }
})

const weekdays = z
  .array(z.enum(WEEKDAY, `must be one of ${Object.values(WEEKDAY).join(', ')}`))
  .min(1, 'must hold at least one day')
  .refine((days) => new Set(days).size === days.length, 'repeats a day')
  .optional()

const fieldBase = { name: fieldName, highlight: z.enum(HIGHLIGHT_KIND).optional() }

const numberShape = {
  type: z.literal(FIELD_TYPE.Number),
  min: z.number().optional(),
  max: z.number().optional(),
  decimals: whole.min(0, 'must not be below 0').max(6, 'must be at most 6').optional(),
  decimalComma: z.boolean().default(false)
}
const textShape = { type: z.literal(FIELD_TYPE.Text), maxLength: whole.positive('must be more than 0').optional() }
const dateShape = {
  type: z.literal(FIELD_TYPE.Date),
  format: z.string().refine(isDateFormat, 'must hold yyyy, yy, MM or dd').default('dd.MM.yyyy')
}

const PATH_STEP = /^(?:\.[A-Za-z_$][\w$]*|\[\d+\]|\['[^'\\]*'\]|\["[^"\\]*"\])/

/** Whether a JSON path is of the subset the fixed items use (`$`, `.name`, `[0]`, `['name']`). */
export function isJsonPath(path: string): boolean {
  if (!path.startsWith('$')) return false
  let rest = path.slice(1)
  for (let step = PATH_STEP.exec(rest); step !== null; step = PATH_STEP.exec(rest)) rest = rest.slice(step[0].length)
  return rest.length === 0
}

const apiShape = {
  request: id.optional(),
  path: z.string().refine(isJsonPath, 'must be a JSON path such as $[0].rate or $.data.value')
}

const apiFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, ...apiShape, ...numberShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...textShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...dateShape })
])

const requestSchema = z.strictObject({
  id: id.default('main'),
  method: z.enum(API_METHOD).default(API_METHOD.Get),
  url: address,
  query: z.record(z.string(), withDates).default({}),
  body: z.record(z.string(), withDates).optional()
})

interface FieldsOfText {
  readonly text: string
  readonly fields: readonly {
    readonly name: string
    readonly type: string
    readonly min?: number
    readonly max?: number
  }[]
}

/** The fields of a fixed item and the names its text holds agree: no field twice, each one in the text, and each name of the text a field. */
function refuseFieldMismatches(item: FieldsOfText, context: z.RefinementCtx): void {
  const names = item.fields.map((field) => field.name)
  refuseRepeats(names, (index) => ['fields', index, 'name'], context, 'field')
  const named = fieldNamesOf(item.text)
  item.fields.forEach((field, index) => {
    if ((field.min ?? -Infinity) > (field.max ?? Infinity)) {
      context.addIssue({ code: 'custom', path: ['fields', index, 'min'], message: 'must not be above max' })
    }
    if (!named.includes(field.name)) {
      context.addIssue({
        code: 'custom',
        path: ['fields', index, 'name'],
        message: `is not {${field.name}} of the text`
      })
    }
  })
  for (const name of named.filter((name) => !names.includes(name))) {
    context.addIssue({ code: 'custom', path: ['text'], message: `has {${name}}, which is not a field of the item` })
  }
}

const itemBase = {
  id,
  weekdays,
  position: whole.positive('must be 1 or more').default(1),
  emoji: text.optional(),
  text,
  subject: z.array(text).min(1, 'must hold at least one word')
}

/** A fixed item filled by an outside API. */
export const apiFixedItemSchema = z
  .strictObject({
    ...itemBase,
    kind: z.literal(FIXED_ITEM_KIND.Api),
    link: address,
    label: text,
    timeoutMs: whole.positive('must be more than 0').max(60_000, 'must be at most 60000').default(10_000),
    retries: whole.min(0, 'must not be below 0').max(5, 'must be at most 5').default(2),
    requests: z.array(requestSchema).min(1, 'must hold at least one request'),
    fields: z.array(apiFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine((item, context) => {
    const requestIds = item.requests.map((request) => request.id)
    refuseRepeats(requestIds, (index) => ['requests', index, 'id'], context)
    item.fields.forEach((field, index) => {
      if (field.request === undefined ? requestIds.length > 1 : !requestIds.includes(field.request)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'request'],
          message:
            field.request === undefined
              ? 'must name one of the requests, since there are several'
              : `names "${field.request}", which is not a request of the item`
        })
      }
    })
    refuseFieldMismatches(item, context)
  })

const searchFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, description: text, ...numberShape }),
  z.strictObject({ ...fieldBase, description: text, ...textShape }),
  z.strictObject({ ...fieldBase, description: text, ...dateShape })
])

/** A fixed item filled from a search; its sources are checked against the bot's sources by the configuration's schema. */
export const searchFixedItemSchema = z
  .strictObject({
    ...itemBase,
    kind: z.literal(FIXED_ITEM_KIND.Search),
    query: text.max(MAX_SEARCH_QUERY_LENGTH, `must be at most ${String(MAX_SEARCH_QUERY_LENGTH)} characters`),
    description: text,
    sources: z.array(id).default([]),
    lookBackHours: whole.positive('must be more than 0').max(168, 'must be at most 168').default(24),
    fields: z.array(searchFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine(refuseFieldMismatches)

/** A fixed item of either kind. */
export const fixedItemSchema = z.discriminatedUnion('kind', [apiFixedItemSchema, searchFixedItemSchema])

export type FixedItem = z.infer<typeof fixedItemSchema>
