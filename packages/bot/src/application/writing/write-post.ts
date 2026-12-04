import type { Digest } from '../../domain/digest'
import type { PostTemplate } from '../../domain/post-template'
import { HIGHLIGHT_LIMIT, NO_WRITING, type PostWriting } from '../../domain/post-writing'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder'
import type { LanguageModel } from '../ports/language-model'
import { writingInput, writingInstruction } from '../prompts'
import { readWriting, SUMMARY_LENGTH, writingAnswerSchema } from './writing-answer'

/**
 * Writes the parts of a post that no template can (task 6.11, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)):
 * each listed item's emoji and the highlights of its title, and the summary at the top of the post, in one request to the model that sees only
 * the titles the post lists. A template that shows none of them (no `{emoji}`, no `{title}` in the item, no summary label) makes no request.
 * Throws `LanguageModelFailed` when the model gives no usable answer.
 */
export class WritePost {
  constructor(private readonly model: LanguageModel) {}

  async write(digest: Digest, template: PostTemplate): Promise<PostWriting> {
    const shown = placeholdersOf(template.item.text)
    const withSummary = template.summary !== undefined
    if (
      digest.listed.length === 0 ||
      (!withSummary && !shown.includes(TemplatePlaceholder.Emoji) && !shown.includes(TemplatePlaceholder.Title))
    ) {
      return NO_WRITING
    }
    const topicOf = new Map(
      digest.sections.flatMap((section) =>
        [...section.items, ...section.parts.flatMap((part) => part.items)].map((item) => [item.id, section.topic.name])
      )
    )
    const byRef = new Map(digest.listed.map((item, index) => [`i${String(index + 1)}`, item]))
    const answer = await this.model.generateStructured({
      instruction: writingInstruction(HIGHLIGHT_LIMIT, SUMMARY_LENGTH),
      input: writingInput(
        new Map([...byRef].map(([ref, item]) => [ref, { topic: topicOf.get(item.id) ?? '', title: item.title }]))
      ),
      answer: writingAnswerSchema([...byRef.keys()])
    })
    return readWriting(answer, byRef, withSummary)
  }
}
