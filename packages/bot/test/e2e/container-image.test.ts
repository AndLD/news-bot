import { execFile, execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'

import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'

/** The variable that names the built image; CI sets it after `docker build`, and without it the spec is skipped (a laptop has no host network). */
const IMAGE_VARIABLE = 'NEWS_BOT_IMAGE'
const image = process.env[IMAGE_VARIABLE]
const run = promisify(execFile)
const NON_ROOT_USER_ID = '1000'

// The image of task 6.1: the container starts from the example environment against the stubs and the MongoDB container (the host network
// reaches both on a Linux runner), runs as a non-root user, and stops cleanly on the stop signal of Docker
const describeWithImage = image ? describe : describe.skip

describeWithImage('the container image', () => {
  const world = useE2eWorld()

  it('starts, polls for the updates of the admin bot as a non-root user, and stops on SIGTERM', async () => {
    const name = `news-bot-e2e-${randomUUID()}`
    const variables = Object.entries(world.environment()).flatMap(([key, value]) => ['-e', `${key}=${value}`])
    const container = spawn('docker', ['run', '--rm', '--network', 'host', '--name', name, ...variables, image ?? ''], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    container.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk
    })
    const exited = new Promise<number | null>((resolve) =>
      container.once('exit', (code) => {
        resolve(code)
      })
    )
    try {
      const adminToken = world.environment()['ADMIN_BOT_TOKEN'] ?? ''
      await world.telegram.waitForCall((call) => call.token === adminToken && call.method === TelegramMethod.GetUpdates)
      expect(execFileSync('docker', ['exec', name, 'id', '-u']).toString().trim()).toBe(NON_ROOT_USER_ID)
      // Asynchronous: the stub servers live in this process and must answer the last request of the stopping bot
      await run('docker', ['stop', '--time', '10', name])
      const code = await exited
      expect({ code, stdout }).toEqual({ code: 0, stdout: expect.stringContaining('stopped') as unknown })
      const messages = stdout
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => (JSON.parse(line) as { msg: unknown }).msg)
      expect(messages).toEqual(['started', 'admin bot polling', 'stop signal received', 'stopped'])
    } finally {
      spawn('docker', ['rm', '--force', name], { stdio: 'ignore' })
    }
  })
})
