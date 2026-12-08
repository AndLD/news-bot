import { TELEGRAM_MESSAGE_LIMIT } from '../../domain/split-post'

const BLOCK_SEPARATOR = '\n\n'
const LINE_SEPARATOR = '\n'

/** The pieces joined by `separator` into as few texts of at most `limit` characters as their order allows. */
function packed(pieces: readonly string[], separator: string, limit: number): string[] {
  const texts: string[] = []
  for (const piece of pieces) {
    const last = texts.at(-1)
    if (last !== undefined && last.length + separator.length + piece.length <= limit) {
      texts[texts.length - 1] = `${last}${separator}${piece}`
    } else {
      texts.push(piece)
    }
  }
  return texts
}

/**
 * A plain answer of the admin bot as the messages Telegram accepts: cut between its blocks, and a block over the limit between its lines. A
 * line over the limit is left whole: no answer holds one.
 */
export function splitMessage(text: string, limit: number = TELEGRAM_MESSAGE_LIMIT): string[] {
  const blocks = text
    .split(BLOCK_SEPARATOR)
    .flatMap((block) => (block.length > limit ? packed(block.split(LINE_SEPARATOR), LINE_SEPARATOR, limit) : [block]))
  return packed(blocks, BLOCK_SEPARATOR, limit)
}
