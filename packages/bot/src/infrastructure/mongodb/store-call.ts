import { StoreFailed } from '../../application/errors/store-failed'

/** Runs a call of the driver, turning its failure into a `StoreFailed` of the operation (stack §3: typed errors at the adapter). */
export async function storeCall<T>(operation: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    throw new StoreFailed(operation, error)
  }
}

/** The options of every write: a field set to undefined is left out, never stored as null. */
export const WRITE_OPTIONS = { ignoreUndefined: true } as const

/** The projection of every read: the documents are the domain's values, and MongoDB's own `_id` stays in the store. */
export const DOMAIN_PROJECTION = { _id: 0 } as const
