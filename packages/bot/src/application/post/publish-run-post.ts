import { composeDigest, withItems, withoutItems } from '../../domain/digest'
import type { Digest } from '../../domain/digest'
import { DomainRuleViolation } from '../../domain/domain-rule-violation'
import { LanguageVerdict } from '../../domain/language-verdict'
import type { FilledFixedItem } from '../../domain/fixed-item'
import { cleanGeneratedText } from '../../domain/generated-text'
import type { NewsItem } from '../../domain/news-item'
import { leaveOutNewsItem, listNewsItem, skipNewsItem } from '../../domain/news-item'
import { leaveOutOfPost, publishPost, rejectPost, withGeneratedText } from '../../domain/post'
import type { ComposedPost, PublishedPost, RejectedPost } from '../../domain/post'
import type { PostTemplate } from '../../domain/post-template'
import { NO_WRITING, type PostWriting } from '../../domain/post-writing'
import { renderPost } from '../../domain/render-post'
import type { TimeWindow } from '../../domain/time-window'
import type { Topic } from '../../domain/topic'
import { LanguageModelFailed } from '../errors/language-model-failed'
import { StoreFailed } from '../errors/store-failed'
import type { CheckPostLanguage, LanguageCheck } from '../language/check-post-language'
import type { Clock } from '../ports/clock'
import type { NewsItemRepository } from '../ports/news-item-repository'
import type { PostRepository } from '../ports/post-repository'
import type { ChannelFailure, Publisher } from '../ports/publisher'
import type { SearchRunRepository } from '../ports/search-run-repository'
import type { GeneratedText, WriteGeneratedText } from '../writing/write-generated-text'
import type { WritePost } from '../writing/write-post'

/** What became of the post of a run. */
export const PublishOutcome = {
  /** The run took no news item, so there is no post. */
  NoPost: 'no-post',
  /** The post is on at least one channel. */
  Published: 'published',
  /** The post failed the language check, or the check could not be made; it is stored as rejected. */
  Rejected: 'rejected',
  /** The post is composed and checked, and no message of it went out anywhere; it stays composed. */
  NotDelivered: 'not-delivered'
} as const
export type PublishOutcome = (typeof PublishOutcome)[keyof typeof PublishOutcome]

/**
 * Why the post went without the parts the model writes (task 6.11), when the model gave no usable answer for them, and why its footer shows the
 * fallback instead of a generated text (task 6.14).
 */
interface WritingProblem {
  readonly writingProblem?: string
  readonly generatedTextProblem?: string
}

export type PostResult = { readonly outcome: typeof PublishOutcome.NoPost } | DeliveryResult

/** What became of a composed post once it was delivered: published, rejected, or still composed when no channel took it. */
export type DeliveryResult =
  | ({
      readonly outcome: typeof PublishOutcome.Published
      readonly post: PublishedPost
      readonly failed: readonly ChannelFailure[]
    } & WritingProblem)
  | ({ readonly outcome: typeof PublishOutcome.Rejected; readonly post: RejectedPost } & WritingProblem)
  | ({
      readonly outcome: typeof PublishOutcome.NotDelivered
      readonly post: ComposedPost
      readonly failed: readonly ChannelFailure[]
    } & WritingProblem)

/** The most characters of a rejection reason or of a problem. */
const REASON_LENGTH = 1000

export interface PublishRunPostDependencies {
  readonly items: Pick<NewsItemRepository, 'ofRun' | 'saveStates'>
  readonly posts: Pick<PostRepository, 'add' | 'save'>
  /** The run of a post, whose window the post shows (task 6.13, I-32). */
  readonly runs: Pick<SearchRunRepository, 'findById'>
  readonly writePost: Pick<WritePost, 'write'>
  readonly writeGeneratedText: Pick<WriteGeneratedText, 'write'>
  readonly checkLanguage: Pick<CheckPostLanguage, 'check'>
  readonly publisher: Pick<Publisher, 'publish'>
  readonly clock: Clock
  readonly topics: readonly Topic[]
  readonly template: PostTemplate
  readonly newsLimit: number
}

/**
 * The post of a search run ([publishing: the post](../../../../../docs/product/publishing.md#the-post), task 4.6): the run's news items are
 * composed into a digest within the news limit, stored as a post whose items are listed or skipped, given the emoji, highlights and summary
 * the model writes (task 6.11), checked for language (an item the check cannot make Ukrainian is left out as skipped, I-16), rendered by the template from the checked texts, published to every channel and stored
 * as published with the ids of its messages. The run's filled fixed items (task 8.6) join their topics; the model neither writes nor checks
 * them, as the template's own text, and the post stores only its news items. A failure of the store is a `StoreFailed`, left to the caller; a failure of the language model
 * in the language check rejects the post with that reason, and in the writing leaves the post without what it writes. The footer's generated
 * text (task 6.14) is written once, for the run's post, checked with the titles and stored with the post before it goes out; a failure of it, of
 * the store too, shows the line's fallback.
 */
export class PublishRunPost {
  constructor(private readonly deps: PublishRunPostDependencies) {}

  async publish(runId: string, fixedItems: readonly FilledFixedItem[] = []): Promise<PostResult> {
    const { items, posts, clock, topics, newsLimit } = this.deps
    const digest = composeDigest(await items.ofRun(runId), topics, newsLimit, fixedItems)
    if (digest === undefined) {
      return { outcome: PublishOutcome.NoPost }
    }
    const composed = await posts.add({
      runId,
      listedItemIds: digest.listed.map((item) => item.id),
      skippedItemIds: digest.skipped.map((item) => item.id),
      composedAt: clock.now()
    })
    await items.saveStates([...digest.listed.map(listNewsItem), ...digest.skipped.map(skipNewsItem)])
    return this.deliver(composed, digest, await this.deps.writeGeneratedText.write(this.deps.template, clock.now()))
  }

  /**
   * Delivers a composed post of `digest`: the model writes its emoji, highlights and summary, the language check runs, and the post is
   * rendered, published to every channel and stored as published, or stored as rejected; when no message of it goes out anywhere, it stays
   * composed. A run's post goes this way with the text `generated` for its footer, and so does a post an administrator sends again (task
   * 6.12), which shows the text stored with it.
   */
  async deliver(composed: ComposedPost, digest: Digest, generated?: GeneratedText): Promise<DeliveryResult> {
    const { clock, template } = this.deps
    const window = await this.windowOf(composed)
    const { writing, writingProblem } = await this.write(digest)
    const unwritten = writingProblem === undefined ? {} : { writingProblem }
    const checked = await this.check(composed, digest.listed, {
      summary: writing.summary?.text,
      generatedText: generated !== undefined && 'text' in generated ? generated.text : undefined
    })
    if (checked.verdict === LanguageVerdict.Rejected) {
      return { outcome: PublishOutcome.Rejected, post: checked.post, ...unwritten }
    }
    const { post: kept, shown } = await this.leaveOut(composed, digest, checked.leftOut)
    const { post, generatedTextProblem } = await this.keepGeneratedText(kept, generated, checked.generatedText)
    const problem = { ...unwritten, ...(generatedTextProblem === undefined ? {} : { generatedTextProblem }) }
    const rendered = renderPost(
      withItems(shown, checked.items),
      template,
      { at: clock.now(), window },
      {
        items: writing.items,
        ...(writing.summary !== undefined && checked.summary !== undefined
          ? { summary: { ...writing.summary, text: checked.summary } }
          : {}),
        ...(post.generatedText === undefined ? {} : { generatedText: post.generatedText })
      }
    )
    const { delivered, failed } = await this.deps.publisher.publish(rendered)
    if (delivered.length === 0 && !failed.some((miss) => miss.messageIds.length > 0)) {
      return { outcome: PublishOutcome.NotDelivered, post, failed, ...problem }
    }
    const published = publishPost(post, delivered, clock.now(), failed, rendered)
    await this.deps.posts.save(published)
    return { outcome: PublishOutcome.Published, post: published, failed, ...problem }
  }

  /** The post and its digest without the items the language check leaves out (I-16): stored as skipped by the post and by the items. */
  private async leaveOut(
    composed: ComposedPost,
    digest: Digest,
    ids: readonly string[]
  ): Promise<{ readonly post: ComposedPost; readonly shown: Digest }> {
    if (ids.length === 0) {
      return { post: composed, shown: digest }
    }
    const out = new Set(ids)
    const post = leaveOutOfPost(composed, out)
    await this.deps.items.saveStates(digest.listed.filter((item) => out.has(item.id)).map(leaveOutNewsItem))
    await this.deps.posts.save(post)
    return { post, shown: withoutItems(digest, out) }
  }

  /**
   * The post with the text generated for it, as the language check left it (`checked`), stored before it goes out, so that a resend shows it and
   * the next post does not repeat it; or the post as it was, with why it shows the fallback.
   */
  private async keepGeneratedText(
    post: ComposedPost,
    generated: GeneratedText | undefined,
    checked: string | undefined
  ): Promise<{ readonly post: ComposedPost; readonly generatedTextProblem?: string }> {
    if (generated === undefined) {
      return { post }
    }
    const withProblem = (problem: string): { post: ComposedPost; generatedTextProblem: string } => ({
      post,
      generatedTextProblem: problem.slice(0, REASON_LENGTH)
    })
    if ('problem' in generated) {
      return withProblem(generated.problem)
    }
    if (checked === undefined) {
      return withProblem('the text did not pass the language check')
    }
    const text = cleanGeneratedText(checked)
    const problem = generated.problemOf(text)
    if (problem !== undefined) {
      return withProblem(problem)
    }
    const stored = withGeneratedText(post, text)
    try {
      await this.deps.posts.save(stored)
      return { post: stored }
    } catch (error) {
      if (!(error instanceof StoreFailed)) {
        throw error
      }
      return withProblem(error.message)
    }
  }

  /** The window of the post's own run, also for a post sent again later. */
  private async windowOf(post: ComposedPost): Promise<TimeWindow> {
    const run = await this.deps.runs.findById(post.runId)
    if (run === undefined) {
      throw new DomainRuleViolation(`the search run ${post.runId} of the post ${post.id} is not stored`)
    }
    return run.timeWindow
  }

  /** What the model writes for the post; a model that gives no usable answer leaves the post without it, with that as the problem. */
  private async write(digest: Digest): Promise<{ readonly writing: PostWriting; readonly writingProblem?: string }> {
    try {
      return { writing: await this.deps.writePost.write(digest, this.deps.template) }
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      return { writing: NO_WRITING, writingProblem: error.message.slice(0, REASON_LENGTH) }
    }
  }

  /** The language check of the post's items; a model that gives no usable answer rejects the post with that as the reason. */
  private async check(
    composed: ComposedPost,
    listed: readonly NewsItem[],
    written: Parameters<CheckPostLanguage['check']>[3]
  ): Promise<LanguageCheck> {
    try {
      return await this.deps.checkLanguage.check(composed, listed, this.deps.template, written)
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) {
        throw error
      }
      const reason = `the language check could not be made: ${error.message}`.slice(0, REASON_LENGTH)
      const rejected = rejectPost(composed, reason, this.deps.clock.now())
      await this.deps.posts.save(rejected)
      return { verdict: LanguageVerdict.Rejected, post: rejected }
    }
  }
}
