/** A third-party API gave no usable answer to a fixed item's request (task 8.6): the item is left out of the run, with the reason. */
export class ApiRequestFailed extends Error {
  constructor(
    /** What failed, without the prefix of the message. */
    readonly reason: string,
    cause?: unknown
  ) {
    super(`the API request failed: ${reason}`, { cause })
    this.name = 'ApiRequestFailed'
  }
}
