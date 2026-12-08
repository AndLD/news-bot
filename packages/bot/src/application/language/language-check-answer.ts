import { z } from 'zod'

import { LanguageModelFailed } from '../errors/language-model-failed'
import { referenceSchema } from '../reference-schema'

/**
 * The model's check of one text: its problems (none when it is correct), when it has some the whole text corrected, and whether the text it
 * leaves (the corrected one, else the given one) is in Ukrainian.
 */
export interface TextCheck {
  readonly ref: string
  readonly problems: readonly string[]
  readonly corrected: string | null
  readonly ukrainian: boolean
}

export interface LanguageCheckAnswer {
  readonly texts: readonly TextCheck[]
}

/** The schema of the answer to a check of the texts of `refs`. */
export function languageCheckAnswerSchema(refs: readonly string[]): z.ZodType<LanguageCheckAnswer> {
  return z.object({
    texts: z.array(
      z.object({
        ref: referenceSchema(refs),
        problems: z.array(z.string()),
        corrected: z.string().nullable(),
        ukrainian: z.boolean()
      })
    )
  })
}

/** A text of the request with the model's check of it. */
export interface CheckedText<Text> {
  readonly text: Text
  readonly check: TextCheck
}

/**
 * The check of every text of the request, in the order of `texts`; a `LanguageModelFailed` when the answer misses a text or checks one
 * twice.
 */
export function readLanguageCheck<Text>(
  answer: LanguageCheckAnswer,
  texts: ReadonlyMap<string, Text>
): CheckedText<Text>[] {
  const checks = new Map<string, TextCheck>()
  for (const check of answer.texts) {
    if (checks.has(check.ref)) {
      throw new LanguageModelFailed(`the language check answers the text ${check.ref} more than once`)
    }
    checks.set(check.ref, check)
  }
  const missing = [...texts.keys()].filter((ref) => !checks.has(ref))
  if (missing.length > 0) {
    throw new LanguageModelFailed(`the language check does not answer the texts ${missing.join(', ')}`)
  }
  return [...texts].map(([ref, text]) => ({ text, check: checks.get(ref) as TextCheck }))
}
