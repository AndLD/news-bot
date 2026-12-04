import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { FIXTURES, fixtureReply } from './replay-stub'
import { type RecordedRequest, StubServer, type StubReply } from './stub-server'

/** The path of the NBU's exchange rates. */
export const NBU_EXCHANGE_PATH = '/NBUStatService/v1/statdirectory/exchange'

/**
 * The NBU's API of the exchange rates (task 8.6): a request for a currency gets its fixture (`nbu/exchange-<code>.json`), and one for a
 * currency with none an empty list, as the NBU answers a date it has no rates for; `failure` answers every request instead.
 */
export class NbuStub extends StubServer {
  failure: StubReply | undefined

  protected override handle(request: RecordedRequest): StubReply {
    if (request.method !== 'GET' || request.path !== NBU_EXCHANGE_PATH) {
      return { status: 404, body: { error: `No route of the stub takes ${request.method} ${request.path}` } }
    }
    if (this.failure !== undefined) {
      return this.failure
    }
    const fixture = `nbu/exchange-${(request.query['valcode'] ?? '').toLowerCase()}.json`
    return existsSync(join(FIXTURES, fixture)) ? fixtureReply(fixture) : { status: 200, body: [] }
  }
}
