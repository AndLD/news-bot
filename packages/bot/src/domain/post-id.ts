import { DomainRuleViolation } from './domain-rule-violation'

/** The letters and digits of a post id: upper case, without the ones easy to confuse when typed (0 and O, 1, I and L). */
export const POST_ID_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/** The length of a post id: 31^6, about 887 million ids, so a collision is rare and is retried by the store. */
export const POST_ID_LENGTH = 6

/** A source of random numbers in [0, 1), injected so that a test can fix the ids. */
export type RandomSource = () => number

/** A new post id, short enough for an administrator to type. */
export function newPostId(random: RandomSource): string {
  return Array.from({ length: POST_ID_LENGTH }, () => {
    const value = random()
    if (!(value >= 0 && value < 1)) {
      throw new DomainRuleViolation(`a random source gave ${String(value)}, outside [0, 1)`)
    }
    return POST_ID_ALPHABET.charAt(Math.floor(value * POST_ID_ALPHABET.length))
  }).join('')
}
