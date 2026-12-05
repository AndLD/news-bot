import type { Outlet } from '../../domain/outlet'

/** Tells the administrators of the outlets a run added (task 8.5). */
export interface OutletsNotice {
  /** Throws when the notice cannot be sent. */
  outletsAdded(outlets: readonly Outlet[]): Promise<void>
}
