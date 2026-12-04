import type { SearchRun, SucceededSearchRun } from '../../domain/search-run'

/** The store of the search runs; a failure of the store is a `StoreFailed`. */
export interface SearchRunRepository {
  /** Stores the run, or replaces the stored run of its id (a run is saved when it starts and again when it finishes). */
  save(run: SearchRun): Promise<void>
  findById(id: string): Promise<SearchRun | undefined>
  /** The run that started last, whatever its outcome. */
  latest(): Promise<SearchRun | undefined>
  /** The successful run whose window ends last: the next window starts where it ends. */
  lastSuccessful(): Promise<SucceededSearchRun | undefined>
}
