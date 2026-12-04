import { z } from 'zod'

/** The model's answer for a fixed item filled from a search (task 8.7): the result it chose, or null, and each field's value as text. */
export interface FixedItemAnswer {
  readonly ref: string | null
  readonly values: Readonly<Record<string, string | null>>
}

/** The shape of the answer: a reference of the results or null, and a value or null for each field by its name. */
export function fixedItemAnswerSchema(
  refs: readonly string[],
  fieldNames: readonly string[]
): z.ZodType<FixedItemAnswer> {
  const [first, ...rest] = refs
  return z.object({
    ref: (first === undefined ? z.null() : z.enum([first, ...rest]).nullable()) as z.ZodType<string | null>,
    values: z.object(Object.fromEntries(fieldNames.map((name) => [name, z.string().nullable()])))
  })
}
