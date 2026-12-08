import type { FeedSearch, KeptOutlet, Outlet, OutletState } from '../../domain/outlet'

/** The store of the outlets the runs found (task 8.5); a failure of the store is a `StoreFailed`. */
export interface OutletRepository {
  /** Every stored outlet, by domain. */
  all(): Promise<readonly Outlet[]>
  /** Stores new outlets; one already stored is left as it is. */
  add(outlets: readonly Outlet[]): Promise<void>
  /** Sets how often each stored outlet of `kept` was kept, and its topics; an outlet not stored is ignored. */
  updateKept(kept: readonly KeptOutlet[]): Promise<void>
  /** Stores the outlet, replacing the one of its domain if there is one (I-21). */
  save(outlet: Outlet): Promise<void>
  /** Removes the outlets of these domains (I-21). */
  remove(domains: readonly string[]): Promise<void>
  /**
   * Records a search of the outlet's feed (task 8.8): when, and what it changes, if anything. An outlet whose feed an administrator added or
   * removed is left as it is.
   */
  setFeed(domain: string, change: FeedSearch | undefined, searchedAt: Date): Promise<void>
  /** Sets the state of a stored outlet, as an administrator's switch of it; whether it is stored. */
  setState(domain: string, state: OutletState): Promise<boolean>
}
