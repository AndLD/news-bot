import type { OutletsOfRun, OutletsWithoutRun } from '../../domain/outlet'
import type { Post } from '../../domain/post'

/** What the store holds of a search run, beside the run itself. */
export interface StoredRunData {
  /** The posts of the run, in any state. */
  readonly posts: readonly Post[]
  readonly newsItems: number
  readonly candidates: number
  readonly outlets: OutletsOfRun
}

/** How many documents a collection holds with the id of a run. */
export interface RunIdPlace {
  readonly collection: string
  readonly documents: number
}

/** What was deleted with a run. */
export interface ErasedRun {
  readonly posts: number
  readonly newsItems: number
  readonly candidates: number
  readonly outlets: OutletsWithoutRun
}

/** Everything the store holds of one search run, read and deleted as a whole (task 6.17); a failure of the store is a `StoreFailed`. */
export interface RunDataRepository {
  read(runId: string): Promise<StoredRunData>
  /**
   * Deletes the run and everything with its id, and changes the outlets as `withoutRun` says of them, all in one transaction: either all of it
   * is done or none. `withoutRun` may be asked more than once, each time with the outlets as they are then.
   */
  erase(runId: string, withoutRun: (outlets: OutletsOfRun) => OutletsWithoutRun): Promise<ErasedRun>
  /** The collections that hold the id of the run; none when nothing of it is left. */
  placesOf(runId: string): Promise<readonly RunIdPlace[]>
}
