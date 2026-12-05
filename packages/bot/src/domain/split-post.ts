import { DomainRuleViolation } from './domain-rule-violation'
import { type PostBlock, PostBlockKind } from './render-post'

/** The most characters of a Telegram text message, counted after its HTML entities are parsed. */
export const TELEGRAM_MESSAGE_LIMIT = 4096

/**
 * The most formatting entities of a Telegram message (I-12): more are refused with `ENTITIES_TOO_LONG`. The Bot API states no number; TDLib, on
 * which the Bot API server runs, holds `MAX_USER_ENTITY_COUNT = 100` as the server-side limit (`td/telegram/MessageEntity.cpp`).
 */
export const TELEGRAM_ENTITY_LIMIT = 100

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

/** The tags of the entities Telegram cuts into pieces where another entity starts or ends inside them (TDLib's splittable entities). */
const SPLITTABLE_TAGS: ReadonlySet<string> = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ins',
  's',
  'strike',
  'del',
  'tg-spoiler'
])

const TAG = /<(\/?)([a-z][a-z-]*)([^>]*)>/gi

/**
 * The formatting entities Telegram makes of a text written in its HTML, at most: one for each pair of tags (a link, a quote and a code
 * included), and one more for each start or end of another entity inside a bold, italic, underline, strikethrough or spoiler, where Telegram
 * cuts it into pieces. The text's tags are balanced, as the renderer writes them.
 */
export function entityCount(html: string): number {
  const open: boolean[] = []
  let count = 0
  const cutOpenSplittables = (): void => {
    count += open.filter(Boolean).length
  }
  for (const [, closing, name = '', attributes = ''] of html.matchAll(TAG)) {
    const tag = name.toLowerCase()
    if (closing === '/') {
      open.pop()
      cutOpenSplittables()
    } else {
      cutOpenSplittables()
      count += 1
      open.push(SPLITTABLE_TAGS.has(tag) || (tag === 'span' && attributes.includes('tg-spoiler')))
    }
  }
  return count
}

/** The limits of one message: its visible characters and its formatting entities. */
export interface MessageLimits {
  readonly characters: number
  readonly entities: number
}

/** Whether a text fits in one message. */
function fits(html: string, limits: MessageLimits): boolean {
  return visibleLength(html) <= limits.characters && entityCount(html) <= limits.entities
}

/** The text of a block as one message shows it: a topic's heading, then its lines in a collapsed quote. */
export function blockText(block: PostBlock): string {
  return block.kind === PostBlockKind.Lines
    ? block.lines.join('\n')
    : `${block.heading}\n${QUOTE_OPEN}${block.lines.join('\n')}${QUOTE_CLOSE}`
}

/**
 * Splits the blocks of a rendered post into the texts of messages sent in a row (tasks 4.4, 6.10, I-12): the blocks go in order, an empty line
 * between two, and a message ends after a whole block when the next would take it over `limit` characters or `entityLimit` formatting
 * entities. A block over a limit on its own starts a message and is split between its lines (between news items), never inside one; a topic's
 * quote is then closed at the end of a message and opened again in the next, so no message cuts a quote or a tag. The empty lines between
 * items are not kept at the start or the end of a message. Throws a `DomainRuleViolation` for one line over a limit.
 */
export function splitPost(
  blocks: readonly PostBlock[],
  limit: number = TELEGRAM_MESSAGE_LIMIT,
  entityLimit: number = TELEGRAM_ENTITY_LIMIT
): string[] {
  const limits: MessageLimits = { characters: limit, entities: entityLimit }
  const messages: string[] = []
  let current = ''
  for (const block of blocks) {
    for (const chunk of chunksOf(block, limits)) {
      if (chunk.trim() === '') {
        continue
      }
      if (current !== '' && fits(current + BLOCK_SEPARATOR + chunk, limits)) {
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

/** The size of a text against the limits of a message. */
interface Size {
  readonly characters: number
  readonly entities: number
}

const sizeOf = (html: string): Size => ({ characters: visibleLength(html), entities: entityCount(html) })

/** The block as one text when it fits in a message, else as the texts of the messages it is split into. */
function chunksOf(block: PostBlock, limits: MessageLimits): string[] {
  const whole = blockText(block)
  if (fits(whole, limits)) {
    return [whole]
  }
  if (block.kind === PostBlockKind.Lines) {
    return packLines(block.lines, limits, limits).map((lines) => lines.join('\n'))
  }
  // A part of a quote takes the quote's entity, and the first part also the heading and its line break
  const quoteEntities = entityCount(QUOTE_OPEN + QUOTE_CLOSE)
  const heading = sizeOf(block.heading)
  const rest: MessageLimits = { characters: limits.characters, entities: limits.entities - quoteEntities }
  const first: MessageLimits = {
    characters: limits.characters - heading.characters - 1,
    entities: rest.entities - heading.entities
  }
  return packLines(block.lines, first, rest).map(
    (lines, index) => `${index === 0 ? `${block.heading}\n` : ''}${QUOTE_OPEN}${lines.join('\n')}${QUOTE_CLOSE}`
  )
}

/**
 * Packs lines in order into groups within `first` for the first group and `rest` for the others, joined by line breaks; the lines are
 * whole texts (their tags balanced), so the characters and the entities of a group are the sums of its lines'.
 */
function packLines(lines: readonly string[], first: MessageLimits, rest: MessageLimits): string[][] {
  const groups: string[][] = []
  let group: string[] = []
  let used: Size = { characters: 0, entities: 0 }
  const roomOf = (index: number): MessageLimits => (index === 0 ? first : rest)
  const within = (size: Size, room: MessageLimits): boolean =>
    size.characters <= room.characters && size.entities <= room.entities
  for (const line of lines) {
    const size = sizeOf(line)
    const joined: Size = { characters: used.characters + 1 + size.characters, entities: used.entities + size.entities }
    if (group.length > 0 && !within(joined, roomOf(groups.length))) {
      groups.push(trimBlankEnds(group))
      group = []
      used = { characters: 0, entities: 0 }
    }
    const room = roomOf(groups.length)
    if (!within(size, room)) {
      throw new DomainRuleViolation(
        `a line of the post has ${String(size.characters)} characters and ${String(size.entities)} formatting entities, over the limit of ${String(room.characters)} and ${String(room.entities)}`
      )
    }
    if (group.length === 0 && line === '') {
      continue
    }
    used =
      group.length === 0
        ? size
        : { characters: used.characters + 1 + size.characters, entities: used.entities + size.entities }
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
