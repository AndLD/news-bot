import { nonUkrainianLettersOf } from '../../../src/domain/non-ukrainian-letters'

describe('nonUkrainianLettersOf', () => {
  it('finds none in a Ukrainian text with Latin names and the letters ї, є, ґ, ь', () => {
    expect(nonUkrainianLettersOf("Ґрунт, їжа, сім'я, F-16 і NATO — усе є")).toEqual([])
  })

  it('finds each letter Ukrainian does not use once, in lower case, in order of appearance', () => {
    expect(nonUkrainianLettersOf('Объявлена ЭВАКУАЦИЯ, ещё ёлка и мы')).toEqual(['ъ', 'э', 'ё', 'ы'])
  })
})
