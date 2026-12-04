import { ApiRequestFailed } from '../../application/errors/api-request-failed'
import type { JsonApi, JsonApiRequest } from '../../application/ports/json-api'
import { ApiMethod } from '../../domain/fixed-item'
import { isTransientStatus } from './http-status'
import { RetryableFailure, retryWithBackoff, wait } from './retry-with-backoff'

/** The largest answer a fixed item's API may give, in bytes: an answer of a few values is far below it. */
const MAX_ANSWER_BYTES = 256 * 1024
const FIRST_BACKOFF_MS = 1000

export interface HttpJsonApiOptions {
  readonly maxAnswerBytes?: number
  readonly firstBackoffMs?: number
  readonly sleep?: (ms: number) => Promise<void>
}

/** Whether an address may be asked: HTTPS, or HTTP to a loopback host, which only the tests' stubs use. */
export function isAllowedApiAddress(address: string): boolean {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return false
  }
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback(url.hostname))
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
}

/**
 * The third-party APIs of the fixed items over HTTP (task 8.6). A request carries no header but the JSON it accepts, so no secret of the
 * bot leaves with it; it follows no redirect, and is cut at its timeout and at the size cap of its answer. A timeout, a lost connection and a
 * transient status are tried again after a growing wait, `retries` times; every failure is an `ApiRequestFailed`.
 */
export class HttpJsonApi implements JsonApi {
  private readonly maxAnswerBytes: number

  constructor(private readonly options: HttpJsonApiOptions = {}) {
    this.maxAnswerBytes = options.maxAnswerBytes ?? MAX_ANSWER_BYTES
  }

  async fetchJson(request: JsonApiRequest): Promise<unknown> {
    if (!isAllowedApiAddress(request.url)) {
      throw new ApiRequestFailed('the address is not HTTPS')
    }
    const text = await retryWithBackoff(() => this.tryOnce(request), {
      maxTries: request.retries + 1,
      firstBackoffMs: this.options.firstBackoffMs ?? FIRST_BACKOFF_MS,
      sleep: this.options.sleep ?? wait,
      exhausted: (failure) => new ApiRequestFailed(failure.message, failure)
    })
    try {
      return JSON.parse(text) as unknown
    } catch (error) {
      throw new ApiRequestFailed('the answer is not JSON', error)
    }
  }

  private async tryOnce(request: JsonApiRequest): Promise<string> {
    const signal = AbortSignal.timeout(request.timeoutMs)
    let response: Response
    try {
      response = await fetch(request.url, {
        method: request.method,
        headers: {
          accept: 'application/json',
          ...(request.method === ApiMethod.Post ? { 'content-type': 'application/json' } : {})
        },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        redirect: 'error',
        signal
      })
    } catch (error) {
      throw timedOut(error)
        ? new RetryableFailure('the API did not answer in time', { cause: error })
        : new RetryableFailure('the API could not be reached', { cause: error })
    }
    if (!response.ok) {
      await response.body?.cancel()
      const failure = `the API answered with status ${String(response.status)}`
      throw isTransientStatus(response.status) ? new RetryableFailure(failure) : new ApiRequestFailed(failure)
    }
    return this.bodyOf(response)
  }

  /** The text of an answer, read no further than the size cap. */
  private async bodyOf(response: Response): Promise<string> {
    const declared = Number(response.headers.get('content-length'))
    if (response.body === null) {
      return ''
    }
    if (declared > this.maxAnswerBytes) {
      await response.body.cancel()
      throw this.tooLarge()
    }
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      for (let read = await reader.read(); !read.done; read = await reader.read()) {
        size += read.value.byteLength
        if (size > this.maxAnswerBytes) {
          await reader.cancel()
          throw this.tooLarge()
        }
        chunks.push(read.value)
      }
    } catch (error) {
      if (error instanceof ApiRequestFailed) {
        throw error
      }
      throw timedOut(error)
        ? new RetryableFailure('the API did not answer in time', { cause: error })
        : new RetryableFailure('the answer of the API could not be read', { cause: error })
    }
    return Buffer.concat(chunks).toString('utf8')
  }

  private tooLarge(): ApiRequestFailed {
    return new ApiRequestFailed(`the answer is larger than ${String(this.maxAnswerBytes)} bytes`)
  }
}

function timedOut(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')
}
