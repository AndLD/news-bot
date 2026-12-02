/** The Cyrillic letters that Ukrainian does not use: a text that holds one is not written in Ukrainian. */
export const NON_UKRAINIAN_LETTERS = ['ё', 'ы', 'э', 'ъ'] as const

const PATTERN = new RegExp(`[${NON_UKRAINIAN_LETTERS.join('')}]`, 'giu')

/** The letters of `text` that Ukrainian does not use, each once, in lower case, in the order they first appear; empty for a Ukrainian text. */
export function nonUkrainianLettersOf(text: string): string[] {
  return [...new Set((text.match(PATTERN) ?? []).map((letter) => letter.toLowerCase()))]
}
