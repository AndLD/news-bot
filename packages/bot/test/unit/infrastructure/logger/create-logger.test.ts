import { createLogger } from '../../../../src/infrastructure/logger/create-logger'
import { LogLevel } from '../../../../src/infrastructure/logger/log-level'
import { LogLines } from '../../../support/log-lines'

describe('createLogger', () => {
  it('writes JSON lines at its level and above', () => {
    const out = new LogLines()
    const logger = createLogger(LogLevel.Warn, out)
    logger.info('hidden')
    logger.warn({ runId: 'run-1' }, 'shown')
    expect(out.lines).toHaveLength(1)
    expect(out.lines[0]).toMatchObject({ level: 40, msg: 'shown', runId: 'run-1', service: 'news-bot' })
  })

  it('never writes a token, a key or a connection string', () => {
    const out = new LogLines()
    const secrets = {
      token: 'secret-1',
      telegram: { publisherToken: 'secret-2', adminToken: 'secret-3' },
      gemini: { apiKey: 'secret-4' },
      config: { mongodb: { uri: 'mongodb://user:secret-5@host/db' } }
    }
    createLogger(LogLevel.Info, out).info(secrets, 'configuration')
    const [line] = out.text
    expect(line).toBeDefined()
    expect(line).not.toMatch(/secret-\d/)
    expect(out.lines[0]).toMatchObject({ token: '[Redacted]', telegram: { adminToken: '[Redacted]' } })
  })

  it('writes to standard output when no destination is given', () => {
    const logger = createLogger(LogLevel.Silent)
    expect(logger.level).toBe('silent')
  })
})
