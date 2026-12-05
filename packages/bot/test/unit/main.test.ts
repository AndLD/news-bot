import { EventEmitter } from 'node:events'

import { run, type HostProcess } from '../../src/main'
import { LogLines } from '../support/log-lines'
import { validEnvironment } from '../support/valid-environment'

class FakeHost extends EventEmitter implements HostProcess {
  exitCode: number | undefined
  constructor(readonly env: Readonly<Record<string, string | undefined>>) {
    super()
  }
}

// Starting and stopping the process does I/O (the admin bot polls Telegram): test/integration/main.test.ts covers it against the stub Telegram
describe('the composition root', () => {
  it('ends with exit code 1 and names the variable when the configuration is invalid', async () => {
    const out = new LogLines()
    const host = new FakeHost({ ...validEnvironment, MONGODB_URI: 'postgres://user:hunter2@db/news' })
    expect(await run(host, out)).toBeUndefined()
    expect(host.exitCode).toBe(1)
    expect(out.lines[0]).toMatchObject({ level: 60, msg: 'the process could not start' })
    expect(out.text.join('')).toContain('MONGODB_URI is invalid')
    expect(out.text.join('')).not.toContain('hunter2')
    expect(host.listenerCount('SIGTERM')).toBe(0)
  })
})
