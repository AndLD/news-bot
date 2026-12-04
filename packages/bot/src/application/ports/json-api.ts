import type { ApiMethod } from '../../domain/fixed-item'

/** A request to a third-party API, its variables already replaced (task 8.6). */
export interface JsonApiRequest {
  readonly method: ApiMethod
  /** The whole address, its query included. */
  readonly url: string
  /** The JSON body of a POST. */
  readonly body?: Readonly<Record<string, string>>
  readonly timeoutMs: number
  /** How many times the request is tried again after a timeout, a lost connection or a transient status. */
  readonly retries: number
}

/** A third-party API that answers JSON: the generic runner of the fixed items asks it. */
export interface JsonApi {
  /**
   * The JSON answer of `request`. Sends no secret of the bot, refuses an address that is not HTTPS (a loopback one excepted, for the tests),
   * and caps the size and the time of the answer. Throws `ApiRequestFailed` when there is no usable answer.
   */
  fetchJson(request: JsonApiRequest): Promise<unknown>
}
