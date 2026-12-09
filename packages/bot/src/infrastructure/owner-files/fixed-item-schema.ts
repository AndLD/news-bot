import { z } from 'zod'

import { ApiMethod, FieldType, FixedItemKind } from '../../domain/fixed-item'
import { badVariablesOf, fieldNamesOf, isDateFormat, pathStepsOf, withVariables } from '../../domain/fixed-item-values'
import { HighlightKind } from '../../domain/post-writing'
import { MAX_SEARCH_QUERY_LENGTH } from '../../domain/search-query'
import { Weekday } from '../../domain/weekday'
import { isAllowedApiAddress } from '../http/http-json-api'

// The schema of a fixed item of a topic (task 8.6), in the topics file. Objects are strict, so a misspelt field is named rather than ignored.

const text = z.string().trim().min(1, 'must not be empty')
const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'must be lower-case letters, digits and hyphens, starting with a letter')
const fieldName = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'must be letters, digits and underscores, starting with a letter')
const whole = z.number().int('must be a whole number')

/** A text whose variables are all dates with a format, such as `{date:yyyyMMdd}`. */
const withDates = z.string().superRefine((value, context) => {
  for (const variable of badVariablesOf(value)) {
    context.addIssue({
      code: 'custom',
      message: `has ${variable}; a variable is {date:<format>} of yyyy, yy, MM and dd`
    })
  }
})

/** An address with its variables, which, once they are replaced, is HTTPS (HTTP only to a loopback host, for the tests). */
const address = withDates.superRefine((value, context) => {
  if (!isAllowedApiAddress(withVariables(value, new Date(0), encodeURIComponent))) {
    context.addIssue({ code: 'custom', message: 'must be an HTTPS address' })
  }
})

/** The days a fixed item is filled on (task 8.9). */
const weekdays = z
  .array(z.enum(Object.values(Weekday), `must be one of ${Object.values(Weekday).join(', ')}`))
  .min(1, 'must hold at least one day')
  .refine((days) => new Set(days).size === days.length, 'repeats a day')
  .optional()

const fieldBase = { name: fieldName, highlight: z.enum(Object.values(HighlightKind)).optional() }

/** What each type of field adds: its checks and its format. */
const numberShape = {
  type: z.literal(FieldType.Number),
  min: z.number().optional(),
  max: z.number().optional(),
  decimals: whole.min(0, 'must not be below 0').max(6, 'must be at most 6').optional(),
  decimalComma: z.boolean().default(false)
}
const textShape = { type: z.literal(FieldType.Text), maxLength: whole.positive('must be more than 0').optional() }
const dateShape = {
  type: z.literal(FieldType.Date),
  format: z.string().refine(isDateFormat, 'must hold yyyy, yy, MM or dd').default('dd.MM.yyyy')
}

/** What a field of an API's item adds: the request whose answer holds it (the only one when unset), and its JSON path there. */
const apiShape = {
  request: id.optional(),
  path: z
    .string()
    .refine((path) => pathStepsOf(path) !== undefined, 'must be a JSON path such as $[0].rate or $.data.value')
}

const apiFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, ...apiShape, ...numberShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...textShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...dateShape })
])

const requestSchema = z.strictObject({
  id: id.default('main'),
  method: z.enum(Object.values(ApiMethod)).default(ApiMethod.Get),
  url: address,
  query: z.record(z.string(), withDates).default({}),
  body: z.record(z.string(), withDates).optional()
})

/** A fixed item filled by a third-party API, as the topics file holds it on its topic (the topic's id is added by the topic's schema). */
export const apiFixedItemSchema = z
  .strictObject({
    kind: z.literal(FixedItemKind.Api),
    id,
    weekdays,
    position: whole.positive('must be 1 or more').default(1),
    emoji: text.optional(),
    text,
    subject: z.array(text).min(1, 'must hold at least one word'),
    link: address,
    label: text,
    timeoutMs: whole.positive('must be more than 0').max(60_000, 'must be at most 60000').default(10_000),
    retries: whole.min(0, 'must not be below 0').max(5, 'must be at most 5').default(2),
    requests: z.array(requestSchema).min(1, 'must hold at least one request'),
    fields: z.array(apiFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine((item, context) => {
    const requestIds = item.requests.map((request) => request.id)
    requestIds.forEach((value, index) => {
      if (requestIds.indexOf(value) !== index) {
        context.addIssue({ code: 'custom', path: ['requests', index, 'id'], message: `repeats the id "${value}"` })
      }
    })
    item.fields.forEach((field, index) => {
      if (field.request === undefined ? item.requests.length > 1 : !requestIds.includes(field.request)) {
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
  .transform((item) => ({
    ...item,
    fields: item.fields.map((field) => ({ ...field, request: field.request ?? item.requests[0]?.id ?? '' }))
  }))

/** The fields of a fixed item and the names its text holds must agree: no field twice, each one in the text, and each name of the text a field. */
function refuseFieldMismatches(
  item: {
    readonly text: string
    readonly fields: readonly {
      readonly name: string
      readonly type: string
      readonly min?: number
      readonly max?: number
    }[]
  },
  context: z.RefinementCtx
): void {
  const names = item.fields.map((field) => field.name)
  item.fields.forEach((field, index) => {
    if (names.indexOf(field.name) !== index) {
      context.addIssue({
        code: 'custom',
        path: ['fields', index, 'name'],
        message: `repeats the field "${field.name}"`
      })
    }
    if (field.type === FieldType.Number && (field.min ?? -Infinity) > (field.max ?? Infinity)) {
      context.addIssue({ code: 'custom', path: ['fields', index, 'min'], message: 'must not be above max' })
    }
    if (!fieldNamesOf(item.text).includes(field.name)) {
      context.addIssue({
        code: 'custom',
        path: ['fields', index, 'name'],
        message: `is not {${field.name}} of the text`
      })
    }
  })
  for (const name of fieldNamesOf(item.text)) {
    if (!names.includes(name)) {
      context.addIssue({ code: 'custom', path: ['text'], message: `has {${name}}, which is not a field of the item` })
    }
  }
}

/** What a field of an item filled from a search adds: what it is, for the model. */
const searchShape = { description: text }

const searchFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, ...searchShape, ...numberShape }),
  z.strictObject({ ...fieldBase, ...searchShape, ...textShape }),
  z.strictObject({ ...fieldBase, ...searchShape, ...dateShape })
])

/** A fixed item filled from a search (task 8.7), as the topics file holds it on its topic; its sources are checked against the sources file. */
export const searchFixedItemSchema = z
  .strictObject({
    kind: z.literal(FixedItemKind.Search),
    id,
    weekdays,
    position: whole.positive('must be 1 or more').default(1),
    emoji: text.optional(),
    text,
    subject: z.array(text).min(1, 'must hold at least one word'),
    query: text.max(MAX_SEARCH_QUERY_LENGTH, `must be at most ${String(MAX_SEARCH_QUERY_LENGTH)} characters`),
    description: text,
    sources: z.array(id).default([]),
    lookBackHours: whole.positive('must be more than 0').max(168, 'must be at most 168').default(24),
    fields: z.array(searchFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine((item, context) => {
    refuseFieldMismatches(item, context)
  })

/** A fixed item of either kind. */
export const fixedItemSchema = z.discriminatedUnion('kind', [apiFixedItemSchema, searchFixedItemSchema])
