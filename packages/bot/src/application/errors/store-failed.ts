/** The store could not do what a repository was asked: the use case records it, and the cause says why. */
export class StoreFailed extends Error {
  constructor(operation: string, cause: unknown) {
    super(`the store failed to ${operation}`, { cause })
    this.name = 'StoreFailed'
  }
}
