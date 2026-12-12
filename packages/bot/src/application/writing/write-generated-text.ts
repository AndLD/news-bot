import { z } from 'zod'

import { cleanGeneratedText, generatedTextProblem } from '../../domain/generated-text'
import { generatedLineOf, type PostTemplate } from '../../domain/post-template'
import { fillPrompt } from '../../domain/prompt-context'
import { dateTextOf, weekdayNameOf } from '../../domain/render-post'
import { LanguageModelFailed } from '../errors/language-model-failed'
import { StoreFailed } from '../errors/store-failed'
import type { LanguageModel } from '../ports/language-model'
import type { PostRepository } from '../ports/post-repository'
import { generatedTextInput, generatedTextInstruction } from '../prompts'

/** How many earlier texts a new one must not repeat. */
export const EARLIER_TEXTS = 30

/** A text the model wrote for a post, with the check its corrections must pass too; or why there is no usable one. */
export type GeneratedText =
  | { readonly text: string; readonly problemOf: (corrected: string) => string | undefined }
  | { readonly problem: string }

const answerSchema = z.object({ text: z.string() })

/**
 * Writes the text of the footer's generated line (task 6.14, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post))
 * in one request to the model, by the prompt of the template with its placeholders filled for the moment of the post (I-36), with the date, the weekday and the texts of the last `EARLIER_TEXTS` posts, which
 * it must not repeat, and without the news. A failure of the request or of the store, and a text that is empty, too long or a repeat, give the
 * problem instead of a text, and the post shows the line's fallback. A template without such a line makes no request.
 */
export class WriteGeneratedText {
  constructor(
    private readonly model: LanguageModel,
    private readonly posts: Pick<PostRepository, 'lastGeneratedTexts'>
  ) {}

  /** The text for a post of the moment `at`; undefined when the template has no generated line. */
  async write(template: PostTemplate, at: Date): Promise<GeneratedText | undefined> {
    const line = generatedLineOf(template)
    if (line === undefined) {
      return undefined
    }
    try {
      const earlierTexts = await this.posts.lastGeneratedTexts(EARLIER_TEXTS)
      const answer = await this.model.generateStructured({
        instruction: generatedTextInstruction(fillPrompt(line.prompt, at), line.maxLength),
        input: generatedTextInput(dateTextOf(at), weekdayNameOf(at), earlierTexts),
        answer: answerSchema
      })
      const text = cleanGeneratedText(answer.text)
      const problemOf = (written: string): string | undefined =>
        generatedTextProblem(written, line.maxLength, earlierTexts)
      const problem = problemOf(text)
      return problem === undefined ? { text, problemOf } : { problem }
    } catch (error) {
      if (!(error instanceof LanguageModelFailed || error instanceof StoreFailed)) {
        throw error
      }
      return { problem: error.message }
    }
  }
}
