import type { IncludedTopic } from '../../../src/domain/search-criteria'
import { searchQueriesOf } from '../../../src/domain/search-query'

const economy: IncludedTopic = {
  topicId: 'economy',
  words: ['НБУ', 'інфляція'],
  queries: ['курс гривні НБУ', 'пенсії Україна']
}
const cities: IncludedTopic = { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['Київрада рішення'] }

describe('the searches of a run', () => {
  it('are every query of every placement, in the order of the criteria, each with its placement', () => {
    expect(searchQueriesOf([economy, cities])).toEqual([
      { placement: economy, query: 'курс гривні НБУ' },
      { placement: economy, query: 'пенсії Україна' },
      { placement: cities, query: 'Київрада рішення' }
    ])
  })

  it('send the queries as the owner wrote them, never the words of the selection', () => {
    const queries = searchQueriesOf([economy]).map(({ query }) => query)
    expect(queries.some((query) => query.includes('інфляція'))).toBe(false)
  })

  it('are none for no placement', () => {
    expect(searchQueriesOf([])).toEqual([])
  })
})
