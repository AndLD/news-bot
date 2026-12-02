import { RandomIdGenerator } from '../../../src/infrastructure/random-id-generator'

describe('RandomIdGenerator', () => {
  it('gives a different id every time', () => {
    const ids = new RandomIdGenerator()
    expect(ids.next()).not.toBe(ids.next())
    expect(ids.next()).toMatch(/^[0-9a-f-]{36}$/)
  })
})
