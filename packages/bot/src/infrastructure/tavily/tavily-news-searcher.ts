import { SearchFailed } from '../../application/errors/search-failed'
import type { NewsSearcher } from '../../application/ports/news-searcher'
import type { NewsCandidate } from '../../domain/news-candidate'
import type { TimeWindow } from '../../domain/time-window'
import { candidatesInWindow, tavilySearchResponseSchema } from './tavily-results'

const MAX_RESULTS = 20
const MAX_TRIES = 3
const FIRST_BACKOFF_MS = 1000
const REQUEST_TIMEOUT_MS = 30_000
const HTTP_TOO_MANY_REQUESTS = 429
const DAY_MS = 24 * 60 * 60 * 1000

export interface TavilyNewsSearcherOptions {
  readonly apiKey: string
  /** The address of the Tavily API, with no trailing slash. */
  readonly apiUrl: string
  /** Waits between two tries of a rate-limited request; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  /** The wait before the second try; it doubles for the third. */
  readonly firstBackoffMs?: number
  readonly requestTimeoutMs?: number
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const day = (date: Date): string => date.toISOString().slice(0, 10)

/** Why a try did not answer; a rate limit and a timeout are tried again, anything else is final. */
class RetryableFailure extends Error {}

/**
 * The news search through Tavily (design record 0001): `POST /search` in the news topic, basic depth, the window as days, then the window
 * applied to the publication times. Retries a rate limit and a timeout with backoff, at most 3 tries; any other failure is a `SearchFailed`.
 */
export class TavilyNewsSearcher implements NewsSearcher {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly requestTimeoutMs: number
  private readonly firstBackoffMs: number

  constructor(private readonly options: TavilyNewsSearcherOptions) {
    this.sleep = options.sleep ?? wait
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
    this.firstBackoffMs = options.firstBackoffMs ?? FIRST_BACKOFF_MS
  }

  async search(query: string, window: TimeWindow): Promise<NewsCandidate[]> {
    const body = JSON.stringify({
      query,
      topic: 'news',
      search_depth: 'basic',
      max_results: MAX_RESULTS,
      start_date: day(window.from),
      // Whether the end date is inclusive is not documented: ask for one day more, the window filter cuts it
      end_date: day(new Date(window.to.getTime() + DAY_MS)),
      include_answer: false,
      include_raw_content: false
    })
    const payload = await this.post(body)
    const parsed = tavilySearchResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new SearchFailed('Tavily answered in an unexpected shape', parsed.error)
    }
    return candidatesInWindow(parsed.data.results, window)
  }

  private async post(body: string): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.tryOnce(body)
      } catch (error) {
        if (!(error instanceof RetryableFailure)) {
          throw error
        }
        if (attempt >= MAX_TRIES) {
          throw new SearchFailed(`${error.message}, ${String(MAX_TRIES)} tries made`, error)
        }
        await this.sleep(this.firstBackoffMs * 2 ** (attempt - 1))
      }
    }
  }

  private async tryOnce(body: string): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(`${this.options.apiUrl}/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
        body,
        signal: AbortSignal.timeout(this.requestTimeoutMs)
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new RetryableFailure('Tavily did not answer in time')
      }
      throw new SearchFailed('Tavily could not be reached', error)
    }
    if (response.status === HTTP_TOO_MANY_REQUESTS) {
      throw new RetryableFailure('Tavily limited the rate of requests')
    }
    if (!response.ok) {
      throw new SearchFailed(`Tavily answered with status ${String(response.status)}`)
    }
    try {
      return await response.json()
    } catch (error) {
      throw new SearchFailed('Tavily answered with a body that is not JSON', error)
    }
  }
}
