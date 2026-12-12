import type { PublishedPost } from '../../domain/post'

/** Tells the administrators what went wrong with a scheduled search run, and when the runs work again (task 6.16). */
export interface RunNotice {
  /** A run failed; `inARow` counts the scheduled runs that failed one after another, this one included. Throws when the notice cannot be sent. */
  runFailed(startedAt: Date, reason: string, inARow: number): Promise<void>
  /** A run succeeded after `failed` runs that failed one after another. Throws when the notice cannot be sent. */
  runsRecovered(startedAt: Date, failed: number): Promise<void>
  /** The post of a run was rejected by the language check. Throws when the notice cannot be sent. */
  postRejected(startedAt: Date, postId: string, reason: string): Promise<void>
  /** No channel took the post of a run. Throws when the notice cannot be sent. */
  postNotDelivered(startedAt: Date, postId: string): Promise<void>
  /** Some channel got only part of the post of a run, even after the later sends of the rest (I-33). Throws when the notice cannot be sent. */
  postPartlyDelivered(startedAt: Date, post: PublishedPost): Promise<void>
  /** A run broke off before it ended, as when the store is down, so its post may be missing. Throws when the notice cannot be sent. */
  runInterrupted(at: Date, reason: string): Promise<void>
}
