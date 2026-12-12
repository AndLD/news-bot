import { isRefusalStatus, isTransientStatus } from '../../../../../src/search/infrastructure/http/http-status.js'

describe('isTransientStatus', () => {
  it.each([408, 429, 500, 502, 503, 504])('calls %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(true)
  })

  it.each([200, 400, 401, 403, 404, 451, 501])('does not call %i transient', (status) => {
    expect(isTransientStatus(status)).toBe(false)
  })
})

describe('isRefusalStatus', () => {
  it.each([401, 403, 429, 451])('calls %i a refusal', (status) => {
    expect(isRefusalStatus(status)).toBe(true)
  })

  it.each([200, 404, 500, 503])('does not call %i a refusal', (status) => {
    expect(isRefusalStatus(status)).toBe(false)
  })
})
