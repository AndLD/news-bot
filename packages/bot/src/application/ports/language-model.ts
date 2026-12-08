import type { z } from 'zod'

/** A request for an answer of a given shape. */
export interface StructuredRequest<Answer> {
  /** What the model is asked to do, and the rules of its judgement. */
  readonly instruction: string
  /** The data the instruction is about, as text. */
  readonly input: string
  /** The shape of the answer: the model is told it, and the answer is parsed by it. */
  readonly answer: z.ZodType<Answer>
}

/** The language model. */
export interface LanguageModel {
  /**
   * The model's answer to the request, parsed by `request.answer`; an answer that does not parse is asked for once more.
   * Throws `LanguageModelFailed` when no valid answer comes, as `LanguageModelUnavailable` when the model was overloaded or limited the rate.
   */
  generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer>
}
