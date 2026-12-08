import { secretCleaner } from '../../../../src/domain/secrets'
import { createLogger } from '../../../../src/infrastructure/logger/create-logger'
import { LogLevel } from '../../../../src/infrastructure/logger/log-level'
import { serializeError } from '../../../../src/infrastructure/logger/serialize-error'
import { LogLines } from '../../../support/log-lines'

const TOKEN = '123456789:AAmade-up-token-for-tests-00000000'
const ADDRESS = `https://api.telegram.org/bot${TOKEN}/sendMessage`

describe('serializeError', () => {
  it('keeps the type, the message, the stack, the code and the causes, and no other property', () => {
    const root = Object.assign(new TypeError('refused'), { code: 'ECONNREFUSED' })
    const error = Object.assign(new Error('send failed', { cause: root }), { payload: { token: TOKEN } })

    expect(serializeError(error)).toEqual({
      type: 'Error',
      message: 'send failed',
      stack: error.stack,
      cause: { type: 'TypeError', message: 'refused', stack: root.stack, code: 'ECONNREFUSED' }
    })
  })

  it('takes the error a library keeps in `error` as the cause', () => {
    const error = Object.assign(new Error('Network request failed!'), { error: new Error('socket hang up') })

    expect(serializeError(error).cause?.message).toBe('socket hang up')
  })

  it('cuts a chain of causes that goes round', () => {
    const error = new Error('again')
    error.cause = error

    let depth = 0
    for (let cause = serializeError(error).cause; cause !== undefined; cause = cause.cause) {
      depth += 1
    }
    expect(depth).toBe(5)
  })

  it('writes what was thrown without being an error', () => {
    expect(serializeError('boom')).toEqual({ type: 'string', message: 'boom' })
  })
})

describe('the errors of a log line', () => {
  it('hold no token and no key: in the message, the address, the stack, a nested cause or another field', () => {
    const out = new LogLines()
    const root = new Error(`request to ${ADDRESS} failed, key gemini-made-up-key`)
    const error = new Error(`could not send with ${TOKEN}`, { cause: new Error('wrapped', { cause: root }) })

    createLogger(LogLevel.Info, out, secretCleaner(['gemini-made-up-key'])).warn(
      { err: error, address: ADDRESS, error: root.message },
      `failed at ${ADDRESS}`
    )

    const [line] = out.text
    expect(line).not.toContain('AAmade-up-token')
    expect(line).not.toContain('gemini-made-up-key')
    expect(out.lines[0]).toMatchObject({
      err: { type: 'Error', cause: { message: 'wrapped', cause: { type: 'Error' } } },
      address: 'https://api.telegram.org/bot[redacted]/sendMessage'
    })
  })
})
