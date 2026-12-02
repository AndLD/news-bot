import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { StubServer, type RecordedRequest, type StubReply } from './stub-server'

/** The folder of the committed answers of the external services (stack §4). */
export const FIXTURES = join(__dirname, '..', '..', 'fixtures')

/** Reads a committed fixture, by its path under the fixtures folder. */
export function readFixture(path: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, path), 'utf8')) as unknown
}

/** A route of a replaying stub: the requests it takes and the fixture it answers when no reply is queued. */
export interface ReplayRoute {
  readonly method: string
  readonly path: RegExp
  /** The path of its fixture under the fixtures folder. */
  readonly fixture: string
}

/**
 * A stub that replays committed fixtures: each request of a route gets the next reply queued for that route, else the route's fixture. A
 * request no route takes gets 404, so a wrong address shows in the test.
 */
export class ReplayStub<Route extends string> extends StubServer {
  private readonly queued = new Map<Route, StubReply[]>()

  constructor(private readonly routes: Readonly<Record<Route, ReplayRoute>>) {
    super()
  }

  /** Queues the answer of the next request of `route`: a fixture by its path, or a body with a status (a failure of the service). */
  queueReply(route: Route, reply: { readonly fixture: string } | StubReply): void {
    const next = 'fixture' in reply ? { status: 200, body: readFixture(reply.fixture) } : reply
    this.queued.set(route, [...(this.queued.get(route) ?? []), next])
  }

  /** The requests of `route` received so far, oldest first. */
  requestsOf(route: Route): RecordedRequest[] {
    return this.requests.filter((request) => this.routeOf(request) === route)
  }

  protected override handle(request: RecordedRequest): StubReply {
    const route = this.routeOf(request)
    if (route === undefined) {
      return { status: 404, body: { error: `No route of the stub takes ${request.method} ${request.path}` } }
    }
    return this.queued.get(route)?.shift() ?? { status: 200, body: readFixture(this.routes[route].fixture) }
  }

  private routeOf(request: RecordedRequest): Route | undefined {
    return (Object.keys(this.routes) as Route[]).find(
      (name) => this.routes[name].method === request.method && this.routes[name].path.test(request.path)
    )
  }
}

/** The routes of the Tavily API that the news search calls. */
export const TavilyRoute = { Search: 'search' } as const
export type TavilyRoute = (typeof TavilyRoute)[keyof typeof TavilyRoute]

/** A stub of the Tavily API: `POST /search` replays `tavily/search.json`. */
export function createTavilyStub(): ReplayStub<TavilyRoute> {
  return new ReplayStub<TavilyRoute>({
    [TavilyRoute.Search]: { method: 'POST', path: /^\/search$/, fixture: 'tavily/search.json' }
  })
}

/** The routes of the Gemini API that the language model calls. */
export const GeminiRoute = { GenerateContent: 'generateContent' } as const
export type GeminiRoute = (typeof GeminiRoute)[keyof typeof GeminiRoute]

/** A stub of the Gemini API: `POST /v1beta/models/<model>:generateContent` replays `gemini/generate-content.json`. */
export function createGeminiStub(): ReplayStub<GeminiRoute> {
  return new ReplayStub<GeminiRoute>({
    [GeminiRoute.GenerateContent]: {
      method: 'POST',
      path: /^\/v1beta\/models\/[\w.-]+:generateContent$/,
      fixture: 'gemini/generate-content.json'
    }
  })
}
