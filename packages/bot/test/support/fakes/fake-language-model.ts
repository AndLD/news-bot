import { LanguageModelFailed } from '../../../src/application/errors/language-model-failed'
import type { LanguageModel, StructuredRequest } from '../../../src/application/ports/language-model'

/** What the fake answers to the next request: a JSON value the model would write, or a failure. */
export type FakeReply = { readonly answer: unknown } | { readonly failure: Error }

/**
 * A language model that answers from a queue and parses each answer by the schema of the request, as the adapter does: an answer that does
 * not parse fails with `LanguageModelFailed`. It records every request.
 */
export class FakeLanguageModel implements LanguageModel {
  readonly requests: StructuredRequest<unknown>[] = []
  private readonly replies: FakeReply[] = []

  reply(...replies: FakeReply[]): this {
    this.replies.push(...replies)
    return this
  }

  generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer> {
    this.requests.push(request)
    const reply = this.replies.shift()
    if (reply === undefined) {
      return Promise.reject(new Error('the fake language model has no reply queued'))
    }
    if ('failure' in reply) {
      return Promise.reject(reply.failure)
    }
    const parsed = request.answer.safeParse(reply.answer)
    return parsed.success
      ? Promise.resolve(parsed.data)
      : Promise.reject(new LanguageModelFailed('the answer does not follow the schema', parsed.error))
  }
}
