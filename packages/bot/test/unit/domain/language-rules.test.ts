import type { LanguageRules } from '../../../src/domain/language-rules'
import { forbiddenLettersOf } from '../../../src/domain/language-rules'

const rules: LanguageRules = { nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: [] }

describe('forbiddenLettersOf', () => {
  it('finds none in a Ukrainian text with Latin names and the letters ї, є, ґ, ь', () => {
    expect(forbiddenLettersOf("Ґрунт, їжа, сім'я, F-16 і NATO — усе є", rules)).toEqual([])
  })

  it('finds each forbidden letter once, in lower case, in order of appearance', () => {
    expect(forbiddenLettersOf('Объявлена ЭВАКУАЦИЯ, ещё ёлка и мы', rules)).toEqual(['ъ', 'э', 'ё', 'ы'])
  })

  it('follows the letters of the rules, whatever they are', () => {
    expect(forbiddenLettersOf('Ъ ы q', { nonUkrainianLetters: ['Q', 'ъ'], notes: [] })).toEqual(['ъ', 'q'])
  })
})
