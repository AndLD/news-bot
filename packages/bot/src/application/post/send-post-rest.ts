import { type PublishedPost, isPartlyDelivered, withRestSent } from '../../domain/post'
import type { PostRepository } from '../ports/post-repository'
import type { Publisher } from '../ports/publisher'

const MINUTE_MS = 60_000

/**
 * The waits before the bot sends the rest of a partly delivered post itself (I-33): 2 minutes after the run published it, then 3 more, so
 * about 2 and 5 minutes later.
 */
export const REST_LATER_WAITS_MS: readonly number[] = [2 * MINUTE_MS, 3 * MINUTE_MS]

/** The part of the logger the sends of the rest write to. */
export interface SendPostRestLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface SendPostRestDependencies {
  readonly posts: Pick<PostRepository, 'save'>
  readonly publisher: Pick<Publisher, 'sendRest'>
  readonly log: SendPostRestLog
  /** The waits before the later sends, in order. */
  readonly laterWaitsMs: readonly number[]
  /** Waits; it rejects when the bot stops, which ends the later sends. */
  readonly sleep: (ms: number) => Promise<void>
}

/**
 * Sends the rest of a post that some channel got only part of (I-33), to each such channel from its first unsent message on, in order, the
 * post as it was rendered; what went out is stored with the post. The bot does so itself after a run (`later`): after each wait while a
 * channel still misses a part, but never to a channel whose last message got no answer in time, as it may have gone out and only an
 * administrator can see that; a stop of the bot during a wait ends them, the post left as it is stored. An administrator's `/resend` does so at once (`now`), to every channel that misses a part. A failure of the
 * store is a `StoreFailed`, left to the caller.
 */
export class SendPostRest {
  constructor(private readonly deps: SendPostRestDependencies) {}

  /** Sends the rest to every channel that misses a part of the post, and returns the post as it is stored then. */
  async now(post: PublishedPost): Promise<PublishedPost> {
    return this.send(post, true)
  }

  /** Sends the rest after each wait while a channel misses a part that the bot may send again, and returns the post as it is stored then. */
  async later(post: PublishedPost): Promise<PublishedPost> {
    let current = post
    for (const waitMs of this.deps.laterWaitsMs) {
      if (!hasRestToSendItself(current)) {
        break
      }
      this.deps.log.info({ postId: post.id, waitMinutes: waitMs / MINUTE_MS }, 'the rest of a post is sent later')
      try {
        await this.deps.sleep(waitMs)
      } catch (error) {
        // The bot stops: the post stays partly delivered, as stored, for /resend
        this.deps.log.warn(
          { postId: post.id, reason: error instanceof Error ? error.message : String(error) },
          'the rest of a post was not sent: the wait was cut short'
        )
        return current
      }
      current = await this.send(current, false)
    }
    return current
  }

  private async send(post: PublishedPost, uncertainToo: boolean): Promise<PublishedPost> {
    if (!isPartlyDelivered(post)) {
      return post
    }
    let current: PublishedPost = post
    for (const miss of post.missed) {
      if (miss.uncertain === true && !uncertainToo) {
        continue
      }
      const from = miss.messageIds.length
      const { messageIds, failure } = await this.deps.publisher.sendRest(post.rendered, miss.channel, from)
      current = withRestSent(current, miss.channel, messageIds, failure)
      this.deps.log.info(
        { postId: post.id, channel: miss.channel.address, from, sent: messageIds.length, reason: failure?.reason },
        failure === undefined ? 'the rest of a post was sent' : 'the rest of a post could not be sent'
      )
    }
    await this.deps.posts.save(current)
    return current
  }
}

/** Whether a channel misses a part of the post that the bot sends again itself: not one whose last message may have gone out. */
function hasRestToSendItself(post: PublishedPost): boolean {
  return isPartlyDelivered(post) && post.missed.some((miss) => miss.uncertain !== true)
}
