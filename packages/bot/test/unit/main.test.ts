import { EventEmitter } from 'node:events'

import { run, startApplication, type HostProcess } from '../../src/main'
import { LogLines } from '../support/log-lines'
import { validEnvironment } from '../support/valid-environment'

class FakeHost extends EventEmitter implements HostProcess {
  exitCode: number | undefined
  constructor(readonly env: Readonly<Record<string, string | undefined>>) {
    super()
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('the composition root', () => {
  it('starts from a valid environment and stops once', async () => {
    const out = new LogLines()
    const application = startApplication(validEnvironment, out)
    await application.stop()
    await application.stop()
    expect(out.messages()).toEqual(['started', 'stopped'])
    expect(out.text.join('')).not.toContain(validEnvironment['PUBLISHER_BOT_TOKEN'])
  })

  it.each(['SIGTERM', 'SIGINT'])('stops cleanly on %s', async (signal) => {
    const out = new LogLines()
    const host = new FakeHost(validEnvironment)
    expect(run(host, out)).toBeDefined()
    host.emit(signal)
    await settle()
    expect(out.messages()).toEqual(['started', 'stop signal received', 'stopped'])
    expect(host.exitCode).toBe(0)
    expect(host.listenerCount(signal)).toBe(0)
  })

  it('ends with exit code 1 and names the variable when the configuration is invalid', () => {
    const out = new LogLines()
    const host = new FakeHost({ ...validEnvironment, MONGODB_URI: 'postgres://user:hunter2@db/news' })
    expect(run(host, out)).toBeUndefined()
    expect(host.exitCode).toBe(1)
    expect(out.lines[0]).toMatchObject({ level: 60, msg: 'the process could not start' })
    expect(out.text.join('')).toContain('MONGODB_URI is invalid')
    expect(out.text.join('')).not.toContain('hunter2')
    expect(host.listenerCount('SIGTERM')).toBe(0)
  })
})
