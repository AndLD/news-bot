/** The language rules of the post check, which the owner edits (task 4.3a): what a Ukrainian post must not hold, and what the model is told. */
export interface LanguageRules {
  /** The letters Ukrainian does not use: a text that holds one is not written in Ukrainian. Each is one letter. */
  readonly nonUkrainianLetters: readonly string[]
  /** Further rules for the model, each a sentence added to its instruction. */
  readonly notes: readonly string[]
}

/** The letters of `text` that `rules` forbid, each once, in lower case, in the order they first appear; empty for a text that holds none. */
export function forbiddenLettersOf(text: string, rules: LanguageRules): string[] {
  const forbidden = new Set(rules.nonUkrainianLetters.map((letter) => letter.toLowerCase()))
  const found = Array.from(text.toLowerCase()).filter((letter) => forbidden.has(letter))
  return Array.from(new Set(found))
}

/** The letters of Ukrainian that Russian does not use. */
const UKRAINIAN_LETTERS = /[іїєґ]/i

/**
 * Whether titles are written in Ukrainian, by their letters (I-20): more of them hold a letter only Ukrainian has, and none `rules` forbid,
 * than hold a forbidden one.
 */
export function areTitlesUkrainian(titles: readonly string[], rules: LanguageRules): boolean {
  let ukrainian = 0
  let other = 0
  for (const title of titles) {
    if (forbiddenLettersOf(title, rules).length > 0) {
      other += 1
    } else if (UKRAINIAN_LETTERS.test(title)) {
      ukrainian += 1
    }
  }
  return ukrainian > other
}
