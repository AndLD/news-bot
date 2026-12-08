import { isFailureTold } from '../../../src/domain/failure-notice-rule'

describe('which failed runs the admin chat is told of', () => {
  it('are the first, the third and then every sixth of those that fail one after another', () => {
    const told = Array.from({ length: 24 }, (_, index) => index + 1).filter(isFailureTold)

    expect(told).toEqual([1, 3, 6, 12, 18, 24])
  })
})
