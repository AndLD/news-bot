import type { AddressInfo } from 'node:net'
import { startHealthServer } from '../../src/health-server.js'

describe("the runner's health check", () => {
  it('answers ok on /health and nothing else', async () => {
    const server = await startHealthServer(0)
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

    const health = await fetch(`${url}/health`)
    const other = await fetch(`${url}/other`)
    server.close()

    expect(await health.json()).toEqual({ status: 'ok' })
    expect(other.status).toBe(404)
  })
})
