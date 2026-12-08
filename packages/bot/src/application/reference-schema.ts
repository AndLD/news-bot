import { z } from 'zod'

/**
 * A reference of the request in an answer of the model. The list is checked when the answer is parsed and is not part of the JSON schema sent
 * to the model, which is a plain string: Gemini refuses a schema that lists hundreds of allowed values (I-14). The input names the references.
 */
export function referenceSchema(refs: Iterable<string>): z.ZodType<string> {
  const known = new Set(refs)
  return z.string().refine((ref) => known.has(ref), { error: 'the reference is not one of the request' })
}
