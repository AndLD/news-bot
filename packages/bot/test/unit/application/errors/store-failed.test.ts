import { StoreFailed } from '../../../../src/application/errors/store-failed'

describe('StoreFailed', () => {
  it('names the operation and keeps the cause', () => {
    const cause = new Error('connection refused')
    const error = new StoreFailed('save the search run run-1', cause)
    expect(error.message).toBe('the store failed to save the search run run-1')
    expect(error.cause).toBe(cause)
    expect(error.name).toBe('StoreFailed')
  })
})
