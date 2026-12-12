import { API_PREFIX } from '../../src/index.js'

describe('the contracts', () => {
  it('keeps the API under /api, as the edge routes it', () => {
    expect(API_PREFIX).toBe('api')
  })
})
