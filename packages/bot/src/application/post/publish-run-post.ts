import { composeDigest, withItems } from '../../domain/digest'
import { LanguageVerdict } from '../../domain/language-verdict'
import type { NewsItem } from '../../domain/news-item'
import { listNewsItem, skipNewsItem } from '../../domain/news-item'
import { publishPost, rejectPost } from '../../domain/post'
import type { ComposedPost, PublishedPost, RejectedPost } from '../../domain/post'
import type { PostTemplate } from '../../domain/post-template'
import { renderPost } from '../../domain/render-post'
import type { Topic } from '../../domain/topic'
import { LanguageModelFailed } from '../errors/language-model-failed'
import type { CheckPostLanguage, LanguageCheck } from '../language/check-post-language'
import type { Clock } from '../ports/clock'
import type { NewsItemRepository } from '../ports/news-item-repository'
import type { PostRepository } from '../ports/post-repository'
import type { ChannelFailure, Publisher } from '../ports/publisher'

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

export type PostResult =
  | { readonly outcome: typeof PublishOutcome.NoPost }
  | {
      readonly outcome: typeof PublishOutcome.Published
      readonly post: PublishedPost
      readonly failed: readonly ChannelFailure[]
    }
  | { readonly outcome: typeof PublishOutcome.Rejected; readonly post: RejectedPost }
  | {
      readonly outcome: typeof PublishOutcome.NotDelivered
      readonly post: ComposedPost
      readonly failed: readonly ChannelFailure[]
    }

/** The most characters of a rejection reason. */
const REASON_LENGTH = 1000

export interface PublishRunPostDependencies {
  readonly items: Pick<NewsItemRepository, 'ofRun' | 'saveStates'>
  readonly posts: Pick<PostRepository, 'add' | 'save'>
  readonly checkLanguage: Pick<CheckPostLanguage, 'check'>
  readonly publisher: Publisher
  readonly clock: Clock
  readonly topics: readonly Topic[]
  readonly template: PostTemplate
  readonly newsLimit: number
}

/**
 * The post of a search run ([publishing: the post](../../../../../docs/product/publishing.md#the-post), task 4.6): the run's news items are
 * composed into a digest within the news limit, stored as a post whose items are listed or skipped, checked for language, rendered by the
 * template from the checked texts, published to every channel and stored as published with the ids of its messages. A failure of the
 * store is a `StoreFailed`, left to the caller; a failure of the language model rejects the post with that reason.
 */
export class PublishRunPost {
  constructor(private readonly deps: PublishRunPostDependencies) {}

  async publish(runId: string): Promise<PostResult> {
    const { items, posts, clock, topics, template, newsLimit } = this.deps
    const digest = composeDigest(await items.ofRun(runId), topics, newsLimit)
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

    const checked = await this.check(composed, digest.listed)
    if (checked.verdict === LanguageVerdict.Rejected) {
      return { outcome: PublishOutcome.Rejected, post: checked.post }
    }
    const rendered = renderPost(withItems(digest, checked.items), template, clock.now())
    const { delivered, failed } = await this.deps.publisher.publish(rendered)
    if (delivered.length === 0 && !failed.some((miss) => miss.messageIds.length > 0)) {
      return { outcome: PublishOutcome.NotDelivered, post: composed, failed }
    }
    const published = publishPost(composed, delivered, clock.now(), failed)
    await posts.save(published)
    return { outcome: PublishOutcome.Published, post: published, failed }
  }

  /** The language check of the post's items; a model that gives no usable answer rejects the post with that as the reason. */
  private async check(composed: ComposedPost, listed: readonly NewsItem[]): Promise<LanguageCheck> {
    try {
      return await this.deps.checkLanguage.check(composed, listed, this.deps.template)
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
