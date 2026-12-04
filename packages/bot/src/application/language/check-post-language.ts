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

/** What the language check made of a post: its listed items and its summary as the post may show them, or the post stored as rejected. */
export type LanguageCheck =
  | { readonly verdict: typeof LanguageVerdict.Passed; readonly items: readonly NewsItem[]; readonly summary?: string }
  | { readonly verdict: typeof LanguageVerdict.Rejected; readonly post: RejectedPost }

/** The fields of a news item that the language check reads and corrects, when the template's item line shows them. */
const CHECKED_FIELDS = [TemplatePlaceholder.Title, TemplatePlaceholder.Summary] as const
type CheckedField = (typeof CHECKED_FIELDS)[number]

/** One text of the post: the item and the field it comes from, or the post's summary, and what it says. */
type PostText =
  | { readonly itemIndex: number; readonly field: CheckedField; readonly text: string }
  | { readonly itemIndex?: undefined; readonly field: 'summary of the post'; readonly text: string }

/** The most a correction may grow a text, as a factor of its length and a number of characters, before it is ignored. */
const CORRECTION_GROWTH = { factor: 2, extra: 100 } as const
/** The most characters of a rejection reason. */
const REASON_LENGTH = 1000

/**
 * Checks the Ukrainian of a post (task 4.3, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)): the
 * texts of its items that the template shows (the title and the summary), and the summary the model wrote at the top of the post (task 6.11),
 * are checked for the letters the language rules forbid, and by the model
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

  /**
   * The verdict on `post`, whose listed items are `items` in the order it shows them, and whose summary at the top, if it has one, is
   * `summary`; at most two requests to the model.
   */
  async check(
    post: ComposedPost,
    items: readonly NewsItem[],
    template: PostTemplate,
    summary?: string
  ): Promise<LanguageCheck> {
    const shown = placeholdersOf(template.item.text)
    const fields = CHECKED_FIELDS.filter((field) => shown.includes(field))
    const texts: PostText[] = items.flatMap((item, itemIndex) =>
      fields.map((field) => ({ itemIndex, field, text: item[field] }))
    )
    if (summary !== undefined) {
      texts.push({ field: SUMMARY, text: summary })
    }

    const first = await this.problemsOf(texts)
    if (first.problems.length === 0) {
      return passed(items, texts)
    }
    const corrected = texts.map((text, index) => ({ ...text, text: first.corrections[index] ?? text.text }))
    const second = await this.problemsOf(corrected)
    if (second.problems.length === 0) {
      return passed(withTexts(items, corrected), corrected)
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
        problems.push(`${nameOf(text)}: ${found.join(', ')}`)
      }
      return usableCorrection(text.text, check.corrected)
    })
    return { problems, corrections }
  }
}

const SUMMARY = 'summary of the post'

/** The passed verdict, with the summary among `texts` if there is one. */
function passed(items: readonly NewsItem[], texts: readonly PostText[]): LanguageCheck {
  const summary = texts.find((text) => text.itemIndex === undefined)?.text
  return summary === undefined
    ? { verdict: LanguageVerdict.Passed, items }
    : { verdict: LanguageVerdict.Passed, items, summary }
}

/** How a problem names its text: the field and the item, or the summary. */
function nameOf(text: PostText): string {
  return text.itemIndex === undefined ? `the ${text.field}` : `the ${text.field} of item ${String(text.itemIndex + 1)}`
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
