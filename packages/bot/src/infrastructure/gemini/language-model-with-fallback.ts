import { LanguageModelUnavailable } from '../../application/errors/language-model-unavailable'
import type { LanguageModel, StructuredRequest } from '../../application/ports/language-model'
import type { Logger } from '../logger/create-logger'

/**
 * How long a request to the second model may take: it is a larger, slower model than the first, and the selection of 400 candidates, where the
 * runs met the overload, is not answered by it in the 60 s of the first (measured on the real API, I-15).
 */
export const FALLBACK_REQUEST_TIMEOUT_MS = 180_000

/** A language model with the name the log shows. */
export interface NamedLanguageModel {
  readonly name: string
  readonly model: LanguageModel
}

/**
 * The first model, and the second one, if there is one, for a request the first could not answer because it was not available (I-15): it spent
 * its tries on an overload, a rate limit or a timeout. Any other failure, such as a refused request, is not sent to the second model, which
 * would refuse it too. The log says which model answered each request.
 */
export class LanguageModelWithFallback implements LanguageModel {
  constructor(
    private readonly first: NamedLanguageModel,
    private readonly second: NamedLanguageModel | undefined,
    private readonly logger: Pick<Logger, 'info' | 'warn'>
  ) {}

  async generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer> {
    try {
      return await this.ask(this.first, request)
    } catch (error) {
      if (this.second === undefined || !(error instanceof LanguageModelUnavailable)) {
        throw error
      }
      this.logger.warn(
        { model: this.first.name, fallbackModel: this.second.name, reason: error.message },
        'the language model is not available, the second one is asked'
      )
      return this.ask(this.second, request)
    }
  }

  private async ask<Answer>({ name, model }: NamedLanguageModel, request: StructuredRequest<Answer>): Promise<Answer> {
    const answer = await model.generateStructured(request)
    this.logger.info({ model: name }, 'the language model answered')
    return answer
  }
}
