import { DomainRuleViolation } from './domain-rule-violation'
import { type PostBlock, PostBlockKind } from './render-post'

/** The most characters of a Telegram text message, counted after its HTML entities are parsed. */
export const TELEGRAM_MESSAGE_LIMIT = 4096

/** The tags of a topic's collapsed quote. */
export const QUOTE_OPEN = '<blockquote expandable>'
export const QUOTE_CLOSE = '</blockquote>'

/** What separates two blocks of a post: an empty line. */
const BLOCK_SEPARATOR = '\n\n'

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"' }

/** The characters Telegram counts in a text written in its HTML: the tags are not counted, and an entity is one character. */
export function visibleLength(html: string): number {
  return Array.from(
    html.replaceAll(/<[^>]*>/g, '').replaceAll(/&(amp|lt|gt|quot);/g, (_match, name: string) => ENTITIES[name] ?? '')
  ).length
}

/** The text of a block as one message shows it: a topic's heading, then its lines in a collapsed quote. */
export function blockText(block: PostBlock): string {
  return block.kind === PostBlockKind.Lines
    ? block.lines.join('\n')
    : `${block.heading}\n${QUOTE_OPEN}${block.lines.join('\n')}${QUOTE_CLOSE}`
}

/**
 * Splits the blocks of a rendered post into the texts of messages sent in a row (tasks 4.4, 6.10): the blocks go in order, an empty line
 * between two, and a message ends after a whole block when the next would take it over `limit`. A block over the limit on its own starts a
 * message and is split between its lines (between news items), never inside one; a topic's quote is then closed at the end of a message and
 * opened again in the next, so no message cuts a quote or a tag. The empty lines between items are not kept at the start or the end of a
 * message. Throws a `DomainRuleViolation` for one line over the limit.
 */
export function splitPost(blocks: readonly PostBlock[], limit: number = TELEGRAM_MESSAGE_LIMIT): string[] {
  const messages: string[] = []
  let current = ''
  for (const block of blocks) {
    for (const chunk of chunksOf(block, limit)) {
      if (chunk.trim() === '') {
        continue
      }
      if (current !== '' && visibleLength(current) + BLOCK_SEPARATOR.length + visibleLength(chunk) <= limit) {
        current += BLOCK_SEPARATOR + chunk
      } else {
        if (current !== '') {
          messages.push(current)
        }
        current = chunk
      }
    }
  }
  if (current !== '') {
    messages.push(current)
  }
  return messages
}

/** The block as one text when it fits in a message, else as the texts of the messages it is split into. */
function chunksOf(block: PostBlock, limit: number): string[] {
  const whole = blockText(block)
  if (visibleLength(whole) <= limit) {
    return [whole]
  }
  if (block.kind === PostBlockKind.Lines) {
    return packLines(block.lines, limit, limit).map((lines) => lines.join('\n'))
  }
  const headingRoom = visibleLength(block.heading) + 1
  return packLines(block.lines, limit - headingRoom, limit).map(
    (lines, index) => `${index === 0 ? `${block.heading}\n` : ''}${QUOTE_OPEN}${lines.join('\n')}${QUOTE_CLOSE}`
  )
}

/** Packs lines in order into groups of at most `firstLimit` characters for the first and `limit` for the others, joined by line breaks. */
function packLines(lines: readonly string[], firstLimit: number, limit: number): string[][] {
  const groups: string[][] = []
  let group: string[] = []
  let length = 0
  const roomOf = (index: number): number => (index === 0 ? firstLimit : limit)
  for (const line of lines) {
    const size = visibleLength(line)
    if (group.length > 0 && length + 1 + size > roomOf(groups.length)) {
      groups.push(trimBlankEnds(group))
      group = []
      length = 0
    }
    const room = roomOf(groups.length)
    if (size > room) {
      throw new DomainRuleViolation(
        `a line of the post has ${String(size)} characters, over the limit of ${String(room)}`
      )
    }
    if (group.length === 0 && line === '') {
      continue
    }
    length = group.length === 0 ? size : length + 1 + size
    group.push(line)
  }
  groups.push(trimBlankEnds(group))
  return groups.filter((lines) => lines.length > 0)
}

function trimBlankEnds(lines: readonly string[]): string[] {
  const kept = [...lines]
  while (kept.at(-1) === '') {
    kept.pop()
  }
  return kept
}
