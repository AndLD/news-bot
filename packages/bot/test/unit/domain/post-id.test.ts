import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { newPostId, POST_ID_ALPHABET, POST_ID_LENGTH } from '../../../src/domain/post-id'

/** A random source that gives the values in turn, again from the first after the last. */
const sequence =
  (...values: number[]): (() => number) =>
  () => {
    const value = values.shift() ?? 0
    values.push(value)
    return value
  }

describe('newPostId', () => {
  it('draws each character from the alphabet', () => {
    expect(newPostId(sequence(0))).toBe('222222')
    expect(newPostId(sequence(0.9999))).toBe('ZZZZZZ')
    expect(newPostId(sequence(0, 0.5, 0.9999))).toBe('2HZ2HZ')
  })

  it('gives ids of the length, with no character easy to confuse', () => {
    const id = newPostId(Math.random)
    expect(id).toHaveLength(POST_ID_LENGTH)
    expect(id).toMatch(new RegExp(`^[${POST_ID_ALPHABET}]+$`))
    expect(POST_ID_ALPHABET).not.toMatch(/[01OIL]/)
  })

  it.each([1, -0.1, Number.NaN])('refuses a random value of %s', (value) => {
    expect(() => newPostId(() => value)).toThrow(DomainRuleViolation)
  })
})
