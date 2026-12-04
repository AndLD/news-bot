import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { JsonApiRequest } from '../../../../src/application/ports/json-api'
import { HttpJsonApi, isAllowedApiAddress } from '../../../../src/infrastructure/http/http-json-api'
import { NBU_EXCHANGE_PATH, NbuStub } from '../../../support/stubs/nbu-stub'
import { type RecordedRequest, StubServer, type StubReply } from '../../../support/stubs/stub-server'

/** A stub whose answers each test scripts. */
class ScriptedStub extends StubServer {
  handler: (request: RecordedRequest, closing: AbortSignal) => StubReply | Promise<StubReply> = () => ({
    status: 200,
    body: {}
  })

  protected override handle(request: RecordedRequest, closing: AbortSignal): StubReply | Promise<StubReply> {
    return this.handler(request, closing)
  }
}

const noWait = (): Promise<void> => Promise.resolve()

describe('the third-party APIs of the fixed items over HTTP', () => {
  const nbu = new NbuStub()
  const stub = new ScriptedStub()
  const api = new HttpJsonApi({ sleep: noWait })
  const get = (url: string, retries = 0): JsonApiRequest => ({ method: 'GET', url, timeoutMs: 1000, retries })

  beforeAll(async () => {
    await Promise.all([nbu.start(), stub.start()])
  })

  afterEach(() => {
    nbu.failure = undefined
    nbu.clearRequests()
    stub.clearRequests()
  })

  afterAll(async () => {
    await Promise.all([nbu.stop(), stub.stop()])
  })

  it('gets the saved answer of the NBU, sending no header but the JSON it accepts', async () => {
    const answer = await api.fetchJson(get(`${nbu.url}${NBU_EXCHANGE_PATH}?valcode=USD&date=20261205&json`))

    expect(answer).toEqual([expect.objectContaining({ cc: 'USD', rate: 45.2134 })])
    const [request] = nbu.requests
    expect(request?.query).toEqual({ valcode: 'USD', date: '20261205', json: '' })
    expect(request?.headers['accept']).toBe('application/json')
    expect(request?.headers['authorization']).toBeUndefined()
  })

  it('sends the JSON body of a POST', async () => {
    stub.handler = (request) => ({ status: 200, body: { echo: request.body } })

    const answer = await api.fetchJson({ ...get(`${stub.url}/index`), method: 'POST', body: { on: '05.12.2026' } })

    expect(answer).toEqual({ echo: { on: '05.12.2026' } })
  })

  it('tries a transient status again, and fails with it once the retries are spent', async () => {
    nbu.failure = { status: 503, body: {} }

    await expect(api.fetchJson(get(`${nbu.url}${NBU_EXCHANGE_PATH}`, 2))).rejects.toMatchObject({
      name: 'ApiRequestFailed',
      reason: 'the API answered with status 503'
    })
    expect(nbu.requests).toHaveLength(3)
  })

  it('answers once a transient failure passes', async () => {
    let tries = 0
    stub.handler = () => (++tries === 1 ? { status: 429, body: {} } : { status: 200, body: { value: 1 } })

    expect(await api.fetchJson(get(`${stub.url}/value`, 1))).toEqual({ value: 1 })
  })

  it('fails at once on a status that no retry mends, and follows no redirect', async () => {
    stub.handler = () => ({ status: 404, body: {} })
    await expect(api.fetchJson(get(`${stub.url}/missing`, 3))).rejects.toThrow('the API answered with status 404')
    expect(stub.requests).toHaveLength(1)

    stub.handler = () => ({ status: 302, body: '', contentType: 'text/plain' })
    await expect(api.fetchJson(get(`${stub.url}/moved`, 3))).rejects.toThrow('the API answered with status 302')
  })

  it('fails on an answer that is not JSON', async () => {
    stub.handler = () => ({ status: 200, body: '<html>', contentType: 'text/html' })

    await expect(api.fetchJson(get(`${stub.url}/page`))).rejects.toMatchObject({
      name: 'ApiRequestFailed',
      reason: 'the answer is not JSON'
    })
  })

  it('cuts a request at its timeout', async () => {
    stub.handler = (_request, closing) =>
      new Promise((resolve) => {
        closing.addEventListener('abort', () => {
          resolve({ status: 200, body: {} })
        })
      })

    await expect(api.fetchJson({ ...get(`${stub.url}/slow`), timeoutMs: 100 })).rejects.toMatchObject({
      name: 'ApiRequestFailed',
      reason: 'the API did not answer in time'
    })
  })

  it('refuses an answer larger than its cap, whether its length is declared or not', async () => {
    const small = new HttpJsonApi({ sleep: noWait, maxAnswerBytes: 10 })
    stub.handler = () => ({ status: 200, body: { value: 'more than ten bytes' } })
    await expect(small.fetchJson(get(`${stub.url}/large`))).rejects.toThrow('the answer is larger than 10 bytes')

    const chunked: Server = createServer((request, response) => {
      const declared = request.url === '/declared' ? { 'content-length': '21' } : {}
      response.writeHead(200, { 'content-type': 'application/json', ...declared })
      response.write('["more than')
      response.end(' ten bytes"]')
    })
    await new Promise<void>((resolve) => chunked.listen(0, '127.0.0.1', resolve))
    const { port } = chunked.address() as AddressInfo
    try {
      await expect(small.fetchJson(get(`http://127.0.0.1:${String(port)}/`))).rejects.toThrow(
        'the answer is larger than 10 bytes'
      )
      await expect(small.fetchJson(get(`http://127.0.0.1:${String(port)}/declared`))).rejects.toThrow(
        'the answer is larger than 10 bytes'
      )
      expect(await new HttpJsonApi().fetchJson(get(`http://127.0.0.1:${String(port)}/`))).toEqual([
        'more than ten bytes'
      ])
    } finally {
      chunked.closeAllConnections()
      await new Promise((resolve) => chunked.close(resolve))
    }
  })

  it('fails on an empty answer, and on a body cut off or stalled before its end', async () => {
    stub.handler = () => ({ status: 204, body: '', contentType: 'application/json' })
    await expect(api.fetchJson(get(`${stub.url}/empty`))).rejects.toMatchObject({ reason: 'the answer is not JSON' })

    let stall = false
    const partial: Server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.write('["the start', () => {
        if (!stall) {
          setTimeout(() => response.destroy(), 50)
        }
      })
    })
    await new Promise<void>((resolve) => partial.listen(0, '127.0.0.1', resolve))
    const { port } = partial.address() as AddressInfo
    try {
      await expect(api.fetchJson(get(`http://127.0.0.1:${String(port)}/`))).rejects.toMatchObject({
        reason: 'the answer of the API could not be read'
      })
      stall = true
      await expect(
        api.fetchJson({ ...get(`http://127.0.0.1:${String(port)}/`), timeoutMs: 200 })
      ).rejects.toMatchObject({
        reason: 'the API did not answer in time'
      })
    } finally {
      partial.closeAllConnections()
      await new Promise((resolve) => partial.close(resolve))
    }
  })

  it('fails on a host that cannot be reached', async () => {
    await expect(api.fetchJson(get('http://127.0.0.1:9/'))).rejects.toThrow('the API could not be reached')
  })

  it('refuses an address that is not HTTPS, a loopback one excepted', async () => {
    await expect(api.fetchJson(get('http://bank.gov.ua/'))).rejects.toThrow('the address is not HTTPS')
    expect(isAllowedApiAddress('https://bank.gov.ua/x')).toBe(true)
    expect(isAllowedApiAddress('http://localhost:8080/')).toBe(true)
    expect(isAllowedApiAddress('http://[::1]/')).toBe(true)
    expect(isAllowedApiAddress('ftp://bank.gov.ua/')).toBe(false)
    expect(isAllowedApiAddress('not an address')).toBe(false)
  })
})
