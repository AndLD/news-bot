import { DomainRuleViolation } from './domain-rule-violation'

/** The most characters of a Telegram text message, counted after its HTML entities are parsed. */
export const TELEGRAM_MESSAGE_LIMIT = 4096

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"' }

/** The characters Telegram counts in a text written in its HTML: the tags are not counted, and an entity is one character. */
export function visibleLength(html: string): number {
  return Array.from(
    html.replaceAll(/<[^>]*>/g, '').replaceAll(/&(amp|lt|gt|quot);/g, (_match, name: string) => ENTITIES[name] ?? '')
  ).length
}

/**
 * Splits the lines of a rendered post into the texts of messages sent in a row (task 4.4): the lines go in order, joined by line breaks, and a
 * message ends before the line that would take it over `limit`, so a split falls between lines (between news items) and never inside one. The
 * empty lines that separate blocks are not kept at the start or the end of a message. Throws a `DomainRuleViolation` for one line over the limit.
 */
export function splitPost(lines: readonly string[], limit: number = TELEGRAM_MESSAGE_LIMIT): string[] {
  const messages: string[][] = []
  let current: string[] = []
  let length = 0
  for (const line of lines) {
    const size = visibleLength(line)
    if (size > limit) {
      throw new DomainRuleViolation(
        `a line of the post has ${String(size)} characters, over the limit of ${String(limit)}`
      )
    }
    const added = current.length === 0 ? size : length + 1 + size
    if (added > limit) {
      messages.push(current)
      current = []
    }
    if (current.length === 0 && line === '') {
      length = 0
      continue
    }
    length = current.length === 0 ? size : length + 1 + size
    current.push(line)
  }
  messages.push(current)
  return messages.map(trimBlankEnds).filter((message) => message !== '')
}

function trimBlankEnds(lines: readonly string[]): string {
  return lines.join('\n').replace(/^\n+|\n+$/g, '')
}
