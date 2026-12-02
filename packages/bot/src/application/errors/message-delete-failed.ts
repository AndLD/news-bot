/** A message could not be deleted from its channel: the use case records it, and the cause says why. A message already gone is not a failure. */
export class MessageDeleteFailed extends Error {
  constructor(reason: string, cause?: unknown) {
    super(`a message could not be deleted: ${reason}`, { cause })
    this.name = 'MessageDeleteFailed'
  }
}
