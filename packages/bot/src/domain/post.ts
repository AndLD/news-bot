import type { ChannelMessages, MissedChannel } from './channel'
import { isSameChannel } from './channel'
import { DomainRuleViolation } from './domain-rule-violation'
import { PostState } from './post-state'

/** What every post holds, whatever its state. */
export interface PostFields {
  /** The post id: the id of the post in news-bot's own store, which an administrator types to name it. */
  readonly id: string
  /** The search run whose news items the post lists. */
  readonly runId: string
  /** The news items the post lists, in the order it shows them. */
  readonly listedItemIds: readonly string[]
  /** The news items of the run that the post leaves out, over the news limit. */
  readonly skippedItemIds: readonly string[]
  readonly composedAt: Date
  /** The text the model wrote for the footer's generated line (task 6.14); absent when the post shows the fallback, and in an older post. */
  readonly generatedText?: string
}

/** A post composed from a run's news items and not yet published or rejected. */
export interface ComposedPost extends PostFields {
  readonly state: typeof PostState.Composed
}

/** A post on every channel, with the ids of its messages there. */
export interface PublishedPost extends PostFields {
  readonly state: typeof PostState.Published
  readonly publishedAt: Date
  readonly messages: readonly ChannelMessages[]
  /** The channels that did not get the post whole, with the messages that did go out there; absent in a post stored before they were kept. */
  readonly missed?: readonly MissedChannel[]
}

/** A post that failed the language check twice and was never published. */
export interface RejectedPost extends PostFields {
  readonly state: typeof PostState.Rejected
  readonly rejectedAt: Date
  readonly rejectionReason: string
}

/** A published post taken off every network; the store keeps it, with the time of the deletion and the ids its messages had. */
export interface DeletedPost extends PostFields {
  readonly state: typeof PostState.Deleted
  readonly publishedAt: Date
  readonly messages: readonly ChannelMessages[]
  readonly missed?: readonly MissedChannel[]
  readonly deletedAt: Date
}

/** The one message a search run publishes to every channel: its news items grouped by topic. */
export type Post = ComposedPost | PublishedPost | RejectedPost | DeletedPost

/** A post of a run that took news items: it lists at least one, and no item is both listed and skipped, or listed twice. */
export function composePost(fields: PostFields): ComposedPost {
  if (fields.id.trim() === '') {
    throw new DomainRuleViolation('a post needs a post id')
  }
  if (fields.listedItemIds.length === 0) {
    throw new DomainRuleViolation(`the post ${fields.id} lists no news item`)
  }
  const all = [...fields.listedItemIds, ...fields.skippedItemIds]
  const repeated = all.find((itemId, index) => all.indexOf(itemId) !== index)
  if (repeated !== undefined) {
    throw new DomainRuleViolation(`the post ${fields.id} names the news item ${repeated} twice`)
  }
  return { ...fields, state: PostState.Composed }
}

/**
 * The post once it is on the channels, with the ids of its messages in each, and the channels that missed it with the messages that went out
 * there. A post must have at least one message somewhere; the media that went out before a text failed counts.
 */
export function publishPost(
  post: Post,
  messages: readonly ChannelMessages[],
  at: Date,
  missed: readonly MissedChannel[] = []
): PublishedPost {
  const composed = expectState(post, PostState.Composed)
  if (messages.length === 0 && !missed.some((miss) => miss.messageIds.length > 0)) {
    throw new DomainRuleViolation(`the post ${post.id} was published to no channel`)
  }
  missed.forEach((miss, index) => {
    const named = [...messages.map((entry) => entry.channel), ...missed.slice(0, index).map((other) => other.channel)]
    if (named.some((channel) => isSameChannel(channel, miss.channel))) {
      throw new DomainRuleViolation(`the post ${post.id} names the channel ${miss.channel.address} twice`)
    }
  })
  messages.forEach((entry, index) => {
    if (entry.messageIds.length === 0) {
      throw new DomainRuleViolation(`the post ${post.id} has no message id in ${entry.channel.address}`)
    }
    if (messages.findIndex((other) => isSameChannel(other.channel, entry.channel)) !== index) {
      throw new DomainRuleViolation(`the post ${post.id} names the channel ${entry.channel.address} twice`)
    }
  })
  expectNotBefore(post.id, at, composed.composedAt)
  return { ...base(composed), state: PostState.Published, publishedAt: at, messages, missed }
}

/** The composed post without the listed items of `ids`, which it skips instead (I-16); it must keep at least one listed item. */
export function leaveOutOfPost(post: ComposedPost, ids: ReadonlySet<string>): ComposedPost {
  return composePost({
    ...base(post),
    listedItemIds: post.listedItemIds.filter((id) => !ids.has(id)),
    skippedItemIds: [...post.skippedItemIds, ...post.listedItemIds.filter((id) => ids.has(id))]
  })
}

/** The composed post with the text the model wrote for its footer (task 6.14). */
export function withGeneratedText(post: ComposedPost, generatedText: string): ComposedPost {
  return { ...post, generatedText }
}

/** The post as the language check left it, unpublished, with the reason. */
export function rejectPost(post: Post, reason: string, at: Date): RejectedPost {
  const composed = expectState(post, PostState.Composed)
  if (reason.trim() === '') {
    throw new DomainRuleViolation(`the rejection of the post ${post.id} needs a reason`)
  }
  expectNotBefore(post.id, at, composed.composedAt)
  return { ...base(composed), state: PostState.Rejected, rejectedAt: at, rejectionReason: reason }
}

/** The post once it is deleted from every network: it keeps its publication, its message ids and the deletion time. */
export function deletePost(post: Post, at: Date): DeletedPost {
  const published = expectState(post, PostState.Published)
  expectNotBefore(post.id, at, published.publishedAt)
  return { ...published, state: PostState.Deleted, deletedAt: at }
}

function expectState<S extends PostState>(post: Post, state: S): Extract<Post, { state: S }> {
  if (post.state !== state) {
    throw new DomainRuleViolation(`the post ${post.id} is ${post.state}, not ${state}`)
  }
  return post as Extract<Post, { state: S }>
}

function expectNotBefore(postId: string, at: Date, earlier: Date): void {
  if (at.getTime() < earlier.getTime()) {
    throw new DomainRuleViolation(
      `the post ${postId} cannot change at ${at.toISOString()}, before ${earlier.toISOString()}`
    )
  }
}

function base(post: ComposedPost): PostFields {
  return {
    id: post.id,
    runId: post.runId,
    listedItemIds: post.listedItemIds,
    skippedItemIds: post.skippedItemIds,
    composedAt: post.composedAt,
    ...(post.generatedText === undefined ? {} : { generatedText: post.generatedText })
  }
}
