import { z } from 'zod'

import { ApiMethod, FieldType, FixedItemKind } from '../../domain/fixed-item'
import { badVariablesOf, fieldNamesOf, isDateFormat, pathStepsOf, withVariables } from '../../domain/fixed-item-values'
import { HighlightKind } from '../../domain/post-writing'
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

const fieldBase = { name: fieldName, highlight: z.enum(Object.values(HighlightKind)).optional() }

/** The fields of a fixed item, each of its type with its checks and its format, and with what its kind of item adds (`extra`). */
export function fieldSchemaWith<Extra extends z.core.$ZodLooseShape>(extra: Extra) {
  return z.discriminatedUnion('type', [
    z.strictObject({
      ...fieldBase,
      ...extra,
      type: z.literal(FieldType.Number),
      min: z.number().optional(),
      max: z.number().optional(),
      decimals: whole.min(0, 'must not be below 0').max(6, 'must be at most 6').optional(),
      decimalComma: z.boolean().default(false)
    }),
    z.strictObject({
      ...fieldBase,
      ...extra,
      type: z.literal(FieldType.Text),
      maxLength: whole.positive('must be more than 0').optional()
    }),
    z.strictObject({
      ...fieldBase,
      ...extra,
      type: z.literal(FieldType.Date),
      format: z.string().refine(isDateFormat, 'must hold yyyy, yy, MM or dd').default('dd.MM.yyyy')
    })
  ])
}

const apiFieldSchema = fieldSchemaWith({
  request: id.optional(),
  path: z
    .string()
    .refine((path) => pathStepsOf(path) !== undefined, 'must be a JSON path such as $[0].rate or $.data.value')
})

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
    const names = item.fields.map((field) => field.name)
    item.fields.forEach((field, index) => {
      if (names.indexOf(field.name) !== index) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'name'],
          message: `repeats the field "${field.name}"`
        })
      }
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
  })
  .transform((item) => ({
    ...item,
    fields: item.fields.map((field) => ({ ...field, request: field.request ?? item.requests[0]?.id ?? '' }))
  }))
