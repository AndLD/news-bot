import { LanguageVerdict } from '../../domain/language-verdict'
import type { NewsItem } from '../../domain/news-item'
import type { LanguageRules } from '../../domain/language-rules'
import { forbiddenLettersOf } from '../../domain/language-rules'
import type { ComposedPost, RejectedPost } from '../../domain/post'
import { rejectPost } from '../../domain/post'
import type { PostTemplate } from '../../domain/post-template'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder'
import type { Clock } from '../ports/clock'
import type { LanguageModel } from '../ports/language-model'
import type { PostRepository } from '../ports/post-repository'
import { languageCheckInput, languageCheckInstruction } from '../prompts'
import { languageCheckAnswerSchema, readLanguageCheck } from './language-check-answer'

/** What the language check made of a post: its listed items as the post may show them, or the post stored as rejected. */
export type LanguageCheck =
  | { readonly verdict: typeof LanguageVerdict.Passed; readonly items: readonly NewsItem[] }
  | { readonly verdict: typeof LanguageVerdict.Rejected; readonly post: RejectedPost }

/** The fields of a news item that the language check reads and corrects, when the template's item line shows them. */
const CHECKED_FIELDS = [TemplatePlaceholder.Title, TemplatePlaceholder.Summary] as const
type CheckedField = (typeof CHECKED_FIELDS)[number]

/** One text of the post: the item and the field it comes from, and what it says. */
interface PostText {
  readonly itemIndex: number
  readonly field: CheckedField
  readonly text: string
}

/** The most a correction may grow a text, as a factor of its length and a number of characters, before it is ignored. */
const CORRECTION_GROWTH = { factor: 2, extra: 100 } as const
/** The most characters of a rejection reason. */
const REASON_LENGTH = 1000

/**
 * Checks the Ukrainian of a post (task 4.3, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)): the
 * texts of its items that the template shows (the title and the summary) are checked for the letters the language rules forbid, and by the model
 * for their language and spelling, in one request that also corrects them. A post with a problem is corrected once and checked again; a
 * second failure stores it as rejected with the reason. The owner's template and topic names are not checked, and the model never writes
 * a link. Throws `LanguageModelFailed` when the model gives no usable answer, and `StoreFailed` when the rejection cannot be stored.
 */
export class CheckPostLanguage {
  constructor(
    private readonly model: LanguageModel,
    private readonly posts: PostRepository,
    private readonly clock: Clock,
    private readonly rules: LanguageRules
  ) {}

  /** The verdict on `post`, whose listed items are `items` in the order it shows them; at most two requests to the model. */
  async check(post: ComposedPost, items: readonly NewsItem[], template: PostTemplate): Promise<LanguageCheck> {
    const shown = placeholdersOf(template.item.text)
    const fields = CHECKED_FIELDS.filter((field) => shown.includes(field))
    const texts = items.flatMap((item, itemIndex) => fields.map((field) => ({ itemIndex, field, text: item[field] })))

    const first = await this.problemsOf(texts)
    if (first.problems.length === 0) {
      return { verdict: LanguageVerdict.Passed, items }
    }
    const corrected = texts.map((text, index) => ({ ...text, text: first.corrections[index] ?? text.text }))
    const second = await this.problemsOf(corrected)
    if (second.problems.length === 0) {
      return { verdict: LanguageVerdict.Passed, items: withTexts(items, corrected) }
    }
    const reason = `the language check failed after the correction: ${second.problems.join('; ')}`.slice(
      0,
      REASON_LENGTH
    )
    const rejected = rejectPost(post, reason, this.clock.now())
    await this.posts.save(rejected)
    return { verdict: LanguageVerdict.Rejected, post: rejected }
  }

  /** The problems of the texts, each naming its text, and the model's correction of each text (undefined when it gives none, or one too long). */
  private async problemsOf(
    texts: readonly PostText[]
  ): Promise<{ readonly problems: string[]; readonly corrections: (string | undefined)[] }> {
    if (texts.length === 0) {
      return { problems: [], corrections: [] }
    }
    const byRef = new Map(texts.map((text, index) => [`t${String(index + 1)}`, text]))
    const answer = await this.model.generateStructured({
      instruction: languageCheckInstruction(this.rules),
      input: languageCheckInput(new Map([...byRef].map(([ref, text]) => [ref, text.text]))),
      answer: languageCheckAnswerSchema([...byRef.keys()])
    })
    const problems: string[] = []
    const corrections = readLanguageCheck(answer, byRef).map(({ text, check }) => {
      const letters = forbiddenLettersOf(text.text, this.rules)
      const found = [
        ...(letters.length > 0 ? [`letters Ukrainian does not use: ${letters.join(', ')}`] : []),
        ...check.problems
      ]
      if (found.length > 0) {
        problems.push(`the ${text.field} of item ${String(text.itemIndex + 1)}: ${found.join(', ')}`)
      }
      return usableCorrection(text.text, check.corrected)
    })
    return { problems, corrections }
  }
}

function usableCorrection(text: string, corrected: string | null): string | undefined {
  if (corrected === null || corrected.trim() === '') {
    return undefined
  }
  return corrected.length <= text.length * CORRECTION_GROWTH.factor + CORRECTION_GROWTH.extra ? corrected : undefined
}

function withTexts(items: readonly NewsItem[], texts: readonly PostText[]): NewsItem[] {
  return items.map((item, itemIndex) =>
    texts
      .filter((text) => text.itemIndex === itemIndex)
      .reduce<NewsItem>((current, text) => ({ ...current, [text.field]: text.text }), item)
  )
}
