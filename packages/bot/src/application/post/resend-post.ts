import { composeDigest, type Digest } from '../../domain/digest'
import { DomainRuleViolation } from '../../domain/domain-rule-violation'
import { type FixedItemsOfRun, NO_FIXED_ITEMS } from '../../domain/fixed-item'
import type { NewsItem } from '../../domain/news-item'
import { type ComposedPost, isPartlyDelivered, type PublishedPost } from '../../domain/post'
import { PostState } from '../../domain/post-state'
import type { Topic } from '../../domain/topic'
import type { FillFixedItems } from '../fixed-items/fill-fixed-items'
import type { Clock } from '../ports/clock'
import type { NewsItemRepository } from '../ports/news-item-repository'
import type { PostRepository } from '../ports/post-repository'
import type { SearchSources } from '../search/search-sources'
import type { DeliveryResult, PublishRunPost } from './publish-run-post'
import type { SendPostRest } from './send-post-rest'

/** What became of a request to send a post again that it did not deliver to a channel before. */
export const ResendOutcome = {
  /** No post has this id. */
  NotFound: 'not-found',
  /**
   * The post is published whole, rejected or deleted: only a composed post that reached no channel is sent again, and the rest of a post
   * that a channel got only part of.
   */
  NotComposed: 'not-composed',
  /** The rest of a partly delivered post was sent (I-33); the post says which channels have it whole now and which still miss a part. */
  RestSent: 'rest-sent'
} as const
export type ResendOutcome = (typeof ResendOutcome)[keyof typeof ResendOutcome]

/** The post delivered again (published, rejected, or still not delivered), with the fixed items that could not be filled again. */
export type ResentPost = DeliveryResult & { readonly failedFixedItems: FixedItemsOfRun['failed'] }

export type ResendResult =
  | { readonly outcome: typeof ResendOutcome.NotFound }
  | {
      readonly outcome: typeof ResendOutcome.NotComposed
      readonly state: Exclude<PostState, typeof PostState.Composed>
    }
  | { readonly outcome: typeof ResendOutcome.RestSent; readonly post: PublishedPost }
  | ResentPost

export interface ResendPostDependencies {
  readonly posts: Pick<PostRepository, 'findById'>
  readonly items: Pick<NewsItemRepository, 'ofRun'>
  readonly deliver: Pick<PublishRunPost, 'deliver'>
  readonly clock: Clock
  readonly topics: readonly Topic[]
  /** The sources the fixed items filled from a search ask (task 8.7). */
  readonly sources: Pick<SearchSources, 'forRun'>
  /** Fills the fixed items of the topics again; without it, the post has none. */
  readonly fixedItems?: Pick<FillFixedItems, 'fill' | 'searchesOn'>
  /** Sends the rest of a partly delivered post (I-33); without it, such a post is refused as published. */
  readonly sendRest?: Pick<SendPostRest, 'now'>
}

/**
 * Sends again a post that reached no channel (task 6.12, [administration](../../../../../docs/product/administration.md)): a post stays
 * composed when no channel took it, and its news items are already listed or skipped, so no later run takes them again. The post is built
 * from its stored listed and skipped items as a run builds it: the fixed items of the topics are filled again for the time of the resend,
 * and the post is delivered as a run delivers it (the model writes it, the language check runs, it is published to every channel and stored
 * as published, or stored as rejected; it stays composed when it again reaches no channel). A post that a channel got only part of gets the
 * rest sent, from the first unsent message of each such channel, as it was rendered (I-33). A post in another state is refused. A failure of
 * the store is a `StoreFailed`, left to the caller.
 */
export class ResendPost {
  constructor(private readonly deps: ResendPostDependencies) {}

  async resend(postId: string): Promise<ResendResult> {
    const post = await this.deps.posts.findById(postId)
    if (post === undefined) {
      return { outcome: ResendOutcome.NotFound }
    }
    const { sendRest } = this.deps
    if (sendRest !== undefined && isPartlyDelivered(post)) {
      return { outcome: ResendOutcome.RestSent, post: await sendRest.now(post) }
    }
    if (post.state !== PostState.Composed) {
      return { outcome: ResendOutcome.NotComposed, state: post.state }
    }
    const fixed = await this.fillFixedItems()
    const digest = this.digestOf(post, await this.deps.items.ofRun(post.runId), fixed)
    const delivered = await this.deps.deliver.deliver(post, digest)
    return { ...delivered, failedFixedItems: fixed.failed }
  }

  private async fillFixedItems(): Promise<FixedItemsOfRun> {
    const { fixedItems, sources, clock } = this.deps
    if (fixedItems === undefined) {
      return NO_FIXED_ITEMS
    }
    const at = clock.now()
    return fixedItems.fill(at, await sources.forRun(fixedItems.searchesOn(at)))
  }

  /** The digest of the post's stored items: the listed ones grouped by topic as a run groups them, the skipped ones as they were. */
  private digestOf(post: ComposedPost, runItems: readonly NewsItem[], fixed: FixedItemsOfRun): Digest {
    const byId = new Map(runItems.map((item) => [item.id, item]))
    const stored = (ids: readonly string[]): NewsItem[] =>
      ids.flatMap((id) => {
        const item = byId.get(id)
        return item === undefined ? [] : [item]
      })
    const listed = stored(post.listedItemIds)
    const digest =
      listed.length === 0 ? undefined : composeDigest(listed, this.deps.topics, listed.length, fixed.filled)
    if (digest === undefined || digest.listed.length === 0) {
      throw new DomainRuleViolation(`the news items the post ${post.id} lists are not stored`)
    }
    return { ...digest, skipped: stored(post.skippedItemIds) }
  }
}
