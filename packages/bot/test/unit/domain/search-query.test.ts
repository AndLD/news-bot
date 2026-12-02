import { MAX_SEARCH_QUERY_LENGTH, searchQueryOf } from '../../../src/domain/search-query'

describe('the query of a placement', () => {
  it('is the scope, then the words joined by commas', () => {
    expect(searchQueryOf(['економіка', 'курс валют', 'НБУ'])).toBe('Україна: економіка, курс валют, НБУ')
  })

  it('is kept whole when it is exactly as long as the limit', () => {
    const word = 'а'.repeat(MAX_SEARCH_QUERY_LENGTH - 'Україна: '.length)
    expect(searchQueryOf([word])).toHaveLength(MAX_SEARCH_QUERY_LENGTH)
  })

  it('is cut before the word that does not fit', () => {
    const words = Array.from({ length: 80 }, (_unused, index) => `слово${String(index)}`)
    const query = searchQueryOf(words)
    expect(query.length).toBeLessThanOrEqual(MAX_SEARCH_QUERY_LENGTH)
    expect(query.endsWith(',')).toBe(false)
    expect(words).toContain(query.split(', ').at(-1))
  })

  it('is cut at the comma when the limit falls on the separator', () => {
    const first = 'а'.repeat(MAX_SEARCH_QUERY_LENGTH - 'Україна: '.length)
    expect(searchQueryOf([first, 'друге'])).toBe(`Україна: ${first}`)
  })

  it('is cut inside one very long entry at its last space', () => {
    const entry = `${'б'.repeat(300)} ${'в'.repeat(300)}`
    expect(searchQueryOf([entry])).toBe(`Україна: ${'б'.repeat(300)}`)
  })
})
