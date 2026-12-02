import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { splitPost, TELEGRAM_MESSAGE_LIMIT, visibleLength } from '../../../src/domain/split-post'

describe('visibleLength', () => {
  it('does not count tags and counts an entity as one character', () => {
    expect(visibleLength('<b>A &amp; B</b> <a href="https://example.com/x?a=1&amp;b=2">&lt;go&gt;</a>')).toBe(10)
  })

  it('counts a character outside the basic plane once', () => {
    expect(visibleLength('😀а')).toBe(2)
  })

  it('keeps an unknown entity as its own text', () => {
    expect(visibleLength('&nbsp;')).toBe(6)
  })
})

describe('splitPost', () => {
  const line = (size: number, mark = 'x'): string => mark.repeat(size)

  it('makes one message of a post under the limit, the lines joined by line breaks', () => {
    expect(splitPost(['header', '', '<b>Topic</b>', 'item'])).toEqual(['header\n\n<b>Topic</b>\nitem'])
  })

  it('keeps a post of exactly the limit in one message', () => {
    const lines = [line(2000), line(2000), line(TELEGRAM_MESSAGE_LIMIT - 4002)]
    expect(splitPost(lines)).toHaveLength(1)
    expect(visibleLength(splitPost(lines)[0] ?? '')).toBe(TELEGRAM_MESSAGE_LIMIT)
  })

  it('splits between lines when one more character is over the limit, with no line cut', () => {
    const lines = [line(2000, 'a'), line(2000, 'b'), line(TELEGRAM_MESSAGE_LIMIT - 4001, 'c')]
    expect(splitPost(lines)).toEqual([
      `${line(2000, 'a')}\n${line(2000, 'b')}`,
      line(TELEGRAM_MESSAGE_LIMIT - 4001, 'c')
    ])
  })

  it('drops the empty line at a split point, from the end of one message and the start of the next', () => {
    expect(splitPost(['aaaa', '', 'bbbb'], 6)).toEqual(['aaaa', 'bbbb'])
    expect(splitPost(['aaaa', 'bb', '', 'cccc'], 7)).toEqual(['aaaa\nbb', 'cccc'])
  })

  it('counts the visible characters of a line, not its markup', () => {
    const marked = `<a href="https://example.com/${line(500)}">${line(10)}</a>`
    expect(splitPost([marked, marked], 21)).toEqual([`${marked}\n${marked}`])
    expect(splitPost([marked, marked], 20)).toEqual([marked, marked])
  })

  it('splits a long post into messages that each fit and together hold every line in order', () => {
    const lines = Array.from({ length: 200 }, (_value, index) => `• item ${String(index)} ${line(100)}`)
    const messages = splitPost(lines)
    expect(messages.length).toBeGreaterThan(4)
    for (const message of messages) {
      expect(visibleLength(message)).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT)
    }
    expect(messages.join('\n').split('\n')).toEqual(lines)
  })

  it('makes no message of a post with no text', () => {
    expect(splitPost([])).toEqual([])
    expect(splitPost(['', ''])).toEqual([])
  })

  it('refuses one line over the limit rather than cutting it', () => {
    expect(() => splitPost(['ok', line(TELEGRAM_MESSAGE_LIMIT + 1)])).toThrow(DomainRuleViolation)
  })
})
