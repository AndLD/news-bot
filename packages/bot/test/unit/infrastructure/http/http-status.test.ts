import { HttpStatus, isTransientStatus } from '../../../../src/infrastructure/http/http-status'

describe('isTransientStatus', () => {
  it.each(Object.values(HttpStatus))('calls %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(true)
  })

  it.each([200, 400, 401, 403, 404, 501])('does not call %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(false)
  })
})
