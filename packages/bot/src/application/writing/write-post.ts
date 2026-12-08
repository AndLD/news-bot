import type { Digest } from '../../domain/digest'
import type { NewsItem } from '../../domain/news-item'
import type { PostTemplate } from '../../domain/post-template'
import { HIGHLIGHT_LIMIT, type ItemWriting, NO_WRITING, type PostWriting } from '../../domain/post-writing'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder'
import { LanguageModelFailed } from '../errors/language-model-failed'
import type { LanguageModel } from '../ports/language-model'
import { writingInput, writingInstruction, type WritingInputItem } from '../prompts'
import { EmojiGap, emojiGaps, readWriting, SUMMARY_LENGTH, writingAnswerSchema } from './writing-answer'

/** The most items one request writes for (I-17): in a longer list the model leaves items out. */
export const WRITING_PART_SIZE = 30

/** The part of the logger the writing writes to. */
export interface WritingLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

/** A listed item as the post shows it, with the name of its topic. */
interface Listed extends WritingInputItem {
  readonly item: NewsItem
}

/** What the requests gave so far: the writing of the items, and for each item still without an emoji, why. */
interface Written {
  readonly items: Map<string, ItemWriting>
  readonly gaps: Map<string, EmojiGap>
}

/**
 * Writes the parts of a post that no template can (task 6.11, [publishing: writing the post](../../../../../docs/product/publishing.md#writing-the-post)):
 * each listed item's emoji and the highlights of its title, and the summary at the top of the post, in requests to the model that see only
 * the titles the post lists. A request writes for at most `WRITING_PART_SIZE` items (I-17), and the first one writes the summary from all the
 * titles. The items that come back without an emoji are asked for once more; how many got one and how many did not, by reason, is logged. A
 * template that shows none of this (no `{emoji}`, no `{title}` in the item, no summary label) makes no request. Throws `LanguageModelFailed`
 * when the first request gives no usable answer; a later one that fails costs only its own items.
 */
export class WritePost {
  constructor(
    private readonly model: LanguageModel,
    private readonly log: WritingLog
  ) {}

  async write(digest: Digest, template: PostTemplate): Promise<PostWriting> {
    const shown = placeholdersOf(template.item.text)
    const withSummary = template.summary !== undefined
    const withEmoji = shown.includes(TemplatePlaceholder.Emoji)
    const withItems = withEmoji || shown.includes(TemplatePlaceholder.Title)
    const listed = listedOf(digest)
    const [firstItem] = listed.values()
    if (firstItem === undefined || (!withSummary && !withItems)) {
      return NO_WRITING
    }
    const runId = firstItem.item.runId
    const written: Written = { items: new Map(), gaps: new Map() }
    const [first = [], ...rest] = partsOf([...listed.keys()])
    const otherItems = rest.flat().flatMap((ref) => listed.get(ref) ?? [])
    const summary = await this.ask(listed, first, withSummary ? { otherItems } : undefined, written)
    // A template that shows nothing of an item needs no request beyond the summary's
    for (const part of withItems ? rest : []) {
      await this.askFurther(runId, listed, part, written)
    }
    if (withEmoji) {
      await this.completeEmoji(runId, listed, written)
    }
    return summary === undefined ? { items: written.items } : { items: written.items, summary }
  }

  /** One request for the items of `refs`, added to what is written; the summary it wrote, when it was asked for one. */
  private async ask(
    listed: ReadonlyMap<string, Listed>,
    refs: readonly string[],
    summary: { readonly otherItems: readonly WritingInputItem[] } | undefined,
    written: Written
  ): Promise<PostWriting['summary']> {
    const asked = new Map(refs.flatMap((ref) => entryOf(listed, ref)))
    const answer = await this.model.generateStructured({
      instruction: writingInstruction(HIGHLIGHT_LIMIT, SUMMARY_LENGTH),
      input: writingInput(asked, summary),
      answer: writingAnswerSchema(refs)
    })
    const read = readWriting(answer, new Map([...asked].map(([ref, { item }]) => [ref, item])), summary !== undefined)
    for (const [id, writing] of read.items) {
      written.items.set(id, merged(written.items.get(id), writing))
    }
    const gaps = emojiGaps(answer, refs)
    for (const ref of refs) {
      const gap = gaps.get(ref)
      if (gap === undefined) {
        written.gaps.delete(ref)
      } else {
        written.gaps.set(ref, gap)
      }
    }
    return read.summary
  }

  /** A request after the first: when it gives no usable answer, its items keep what they have. */
  private async askFurther(
    runId: string,
    listed: ReadonlyMap<string, Listed>,
    refs: readonly string[],
    written: Written
  ): Promise<void> {
    try {
      await this.ask(listed, refs, undefined, written)
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      for (const ref of refs) {
        written.gaps.set(ref, written.gaps.get(ref) ?? EmojiGap.RequestFailed)
      }
      this.log.warn({ runId, items: refs.length, err: error }, 'a request of the writing of a post failed')
    }
  }

  /** Asks once more for the items without an emoji, and logs what the post got. */
  private async completeEmoji(runId: string, listed: ReadonlyMap<string, Listed>, written: Written): Promise<void> {
    const first = countsOf(written.gaps)
    const missing = [...listed.keys()].filter((ref) => written.gaps.has(ref))
    for (const part of partsOf(missing)) {
      await this.askFurther(runId, listed, part, written)
    }
    this.log.info(
      {
        runId,
        items: listed.size,
        withEmoji: listed.size - written.gaps.size,
        askedAgain: missing.length,
        missingAtFirst: first,
        missing: countsOf(written.gaps)
      },
      'the emoji of a post were written'
    )
  }
}

/** The listed items in the order the post shows them, each by the reference the requests name it with. */
function listedOf(digest: Digest): Map<string, Listed> {
  const listed = digest.sections.flatMap((section) =>
    [...section.items, ...section.parts.flatMap((part) => part.items)].map((item) => ({
      item,
      topic: section.topic.name,
      title: item.title
    }))
  )
  return new Map(listed.map((entry, index) => [`i${String(index + 1)}`, entry]))
}

function entryOf(listed: ReadonlyMap<string, Listed>, ref: string): [string, Listed][] {
  const entry = listed.get(ref)
  return entry === undefined ? [] : [[ref, entry]]
}

function partsOf(refs: readonly string[]): string[][] {
  return Array.from({ length: Math.ceil(refs.length / WRITING_PART_SIZE) }, (_none, index) =>
    refs.slice(index * WRITING_PART_SIZE, (index + 1) * WRITING_PART_SIZE)
  )
}

/** An item's writing after another answer: what it had stays, and the answer fills what it lacked. */
function merged(known: ItemWriting | undefined, written: ItemWriting): ItemWriting {
  if (known === undefined) {
    return written
  }
  const emoji = known.emoji ?? written.emoji
  const highlights = known.highlights.length > 0 ? known.highlights : written.highlights
  return emoji === undefined ? { highlights } : { emoji, highlights }
}

function countsOf(gaps: ReadonlyMap<string, EmojiGap>): Record<EmojiGap, number> {
  const count = (reason: EmojiGap): number => [...gaps.values()].filter((gap) => gap === reason).length
  return {
    [EmojiGap.LeftOut]: count(EmojiGap.LeftOut),
    [EmojiGap.NoEmoji]: count(EmojiGap.NoEmoji),
    [EmojiGap.NotOneEmoji]: count(EmojiGap.NotOneEmoji),
    [EmojiGap.RequestFailed]: count(EmojiGap.RequestFailed)
  }
}
