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

/**
 * What the language check made of a post: its listed items and its summary as the post may show them, with the ids of the items it must leave
 * out, or the post stored as rejected.
 */
export type LanguageCheck =
  | {
      readonly verdict: typeof LanguageVerdict.Passed
      readonly items: readonly NewsItem[]
      readonly leftOut: readonly string[]
      readonly summary?: string
    }
  | { readonly verdict: typeof LanguageVerdict.Rejected; readonly post: RejectedPost }

/** The part of the logger the check writes to. */
export interface LanguageCheckLog {
  info(fields: object, message: string): void
}

/** The fields of a news item that the language check reads and corrects, when the template's item line shows them. */
const CHECKED_FIELDS = [TemplatePlaceholder.Title, TemplatePlaceholder.Summary] as const
type CheckedField = (typeof CHECKED_FIELDS)[number]

/** One text of the post: the item and the field it comes from, or the post's summary, and what it says. */
type PostText =
  | { readonly itemIndex: number; readonly field: CheckedField; readonly text: string }
  | { readonly itemIndex?: undefined; readonly field: 'summary of the post'; readonly text: string }

/** A text of one request with what the model and the language rules say of it. */
interface Reading {
  readonly text: PostText
  readonly problems: readonly string[]
  readonly ukrainian: boolean
  /** The model's correction, when it gives a usable one. */
  readonly correction?: string | undefined
}

/** What the model writes for an empty value at times (I-14): it is no correction. */
const NO_CORRECTION = 'null'
/** The most a correction may grow a text, as a factor of its length and a number of characters, before it is ignored. */
const CORRECTION_GROWTH = { factor: 2, extra: 100 } as const
/** The most characters of a rejection reason. */
const REASON_LENGTH = 1000

/**
 * Checks the Ukrainian of a post (task 4.3, I-16, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)):
 * the texts of its items that the template shows (the title and the summary), and the summary the model wrote at the top of the post (task
 * 6.11), are checked for the letters the language rules forbid, and by the model for their language and spelling, in a request that also
 * corrects them. A post with a problem is corrected and checked again, and the corrections of the second check are used too: a remark on
 * spelling, punctuation or style never stops a post. Only an item with a text still not in Ukrainian, or with a forbidden letter, is left
 * out, and such a summary alone; the post is rejected, with the reason, only when no item is left. What was corrected and what remained is
 * logged. The owner's template and topic names are not checked, and the model never writes a link. Throws `LanguageModelFailed` when the
 * model gives no usable answer, and `StoreFailed` when the rejection cannot be stored.
 */
export class CheckPostLanguage {
  constructor(
    private readonly model: LanguageModel,
    private readonly posts: PostRepository,
    private readonly clock: Clock,
    private readonly rules: LanguageRules,
    private readonly log: LanguageCheckLog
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

    const first = await this.read(texts)
    if (first.every((reading) => reading.problems.length === 0 && reading.ukrainian)) {
      return passed(items, texts, [])
    }
    const second = await this.read(first.map(correctedText))
    const final = second.map(correctedText)
    const foreign = final.filter(
      (text, index) => second[index]?.ukrainian !== true || forbiddenLettersOf(text.text, this.rules).length > 0
    )
    const leftOutIndexes = new Set(foreign.flatMap((text) => text.itemIndex ?? []))
    const corrected = withTexts(items, final)
    const kept = corrected.filter((_item, index) => !leftOutIndexes.has(index))
    const leftOut = items.filter((_item, index) => leftOutIndexes.has(index)).map((item) => item.id)
    const remaining = second.filter((reading) => reading.correction === undefined).flatMap(problemOf)
    this.log.info(
      {
        postId: post.id,
        corrected: final.flatMap((text, index) => {
          const before = texts[index]?.text
          return before === text.text ? [] : [{ text: nameOf(text), from: before, to: text.text }]
        }),
        remaining,
        leftOut: foreign.map(nameOf)
      },
      'the language check corrected a post'
    )
    if (items.length > 0 && kept.length === 0) {
      return this.reject(post, [...first, ...second].flatMap(problemOf))
    }
    const shownTexts = final.filter((text) => text.itemIndex !== undefined || !foreign.includes(text))
    return passed(kept, shownTexts, leftOut)
  }

  /** The post stored as rejected: no item of it is left in Ukrainian. */
  private async reject(post: ComposedPost, problems: readonly string[]): Promise<LanguageCheck> {
    const reason = ['no news item of the post is in Ukrainian after the corrections', ...new Set(problems)]
      .join('; ')
      .slice(0, REASON_LENGTH)
    const rejected = rejectPost(post, reason, this.clock.now())
    await this.posts.save(rejected)
    return { verdict: LanguageVerdict.Rejected, post: rejected }
  }

  /** What one request says of each of the texts, in their order. */
  private async read(texts: readonly PostText[]): Promise<Reading[]> {
    if (texts.length === 0) {
      return []
    }
    const byRef = new Map(texts.map((text, index) => [`t${String(index + 1)}`, text]))
    const answer = await this.model.generateStructured({
      instruction: languageCheckInstruction(this.rules),
      input: languageCheckInput(new Map([...byRef].map(([ref, text]) => [ref, text.text]))),
      answer: languageCheckAnswerSchema([...byRef.keys()])
    })
    return readLanguageCheck(answer, byRef).map(({ text, check }) => {
      const letters = forbiddenLettersOf(text.text, this.rules)
      return {
        text,
        problems: [
          ...(letters.length > 0 ? [`letters Ukrainian does not use: ${letters.join(', ')}`] : []),
          ...check.problems
        ],
        ukrainian: check.ukrainian,
        correction: usableCorrection(text.text, check.corrected)
      }
    })
  }
}

const SUMMARY = 'summary of the post'

/** The passed verdict, with the summary among `texts` if there is one. */
function passed(items: readonly NewsItem[], texts: readonly PostText[], leftOut: readonly string[]): LanguageCheck {
  const summary = texts.find((text) => text.itemIndex === undefined)?.text
  const verdict = { verdict: LanguageVerdict.Passed, items, leftOut }
  return summary === undefined ? verdict : { ...verdict, summary }
}

/** How a problem names its text: the field and the item, or the summary. */
function nameOf(text: PostText): string {
  return text.itemIndex === undefined ? `the ${text.field}` : `the ${text.field} of item ${String(text.itemIndex + 1)}`
}

/** The problems of a text as one line that names it; none for a text without. */
function problemOf({ text, problems }: Reading): string[] {
  return problems.length === 0 ? [] : [`${nameOf(text)}: ${problems.join(', ')}`]
}

function correctedText({ text, correction }: Reading): PostText {
  return correction === undefined ? text : { ...text, text: correction }
}

function usableCorrection(text: string, corrected: string | null): string | undefined {
  const written = corrected?.trim() ?? ''
  if (written === '' || written.toLowerCase() === NO_CORRECTION) {
    return undefined
  }
  return written.length <= text.length * CORRECTION_GROWTH.factor + CORRECTION_GROWTH.extra ? written : undefined
}

function withTexts(items: readonly NewsItem[], texts: readonly PostText[]): NewsItem[] {
  return items.map((item, itemIndex) =>
    texts
      .filter((text) => text.itemIndex === itemIndex)
      .reduce<NewsItem>((current, text) => ({ ...current, [text.field]: text.text }), item)
  )
}
