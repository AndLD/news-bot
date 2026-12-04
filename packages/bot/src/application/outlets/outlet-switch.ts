import { type Outlet, outletDomainOf, OutletState } from '../../domain/outlet'
import type { OutletRepository } from '../ports/outlet-repository'

/** What a switch of an outlet from the admin bot did. */
export const OutletSwitchOutcome = {
  /** No stored outlet has the domain. */
  Unknown: 'unknown',
  Changed: 'changed',
  /** The outlet was already in that state. */
  Unchanged: 'unchanged'
} as const

export type OutletSwitchOutcome = (typeof OutletSwitchOutcome)[keyof typeof OutletSwitchOutcome]

export interface OutletSwitchResult {
  readonly outcome: OutletSwitchOutcome
  readonly domain: string
  readonly state: OutletState
}

/**
 * The outlets the runs found, as the admin bot lists and switches them (task 8.5): `/outlets`, and `/outlet off|on <domain>`. An outlet
 * switched off stays stored, so the runs never add it again. Throws `StoreFailed`.
 */
export class OutletSwitch {
  constructor(private readonly outlets: Pick<OutletRepository, 'all' | 'setState'>) {}

  /** The stored outlets, the most kept first, then by domain. */
  async list(): Promise<Outlet[]> {
    return [...(await this.outlets.all())].sort(
      (first, second) => second.keptRuns - first.keptRuns || first.domain.localeCompare(second.domain)
    )
  }

  async switchTo(domain: string, enabled: boolean): Promise<OutletSwitchResult> {
    const name = outletDomainOf(domain)
    const state = enabled ? OutletState.Active : OutletState.Off
    const stored = (await this.outlets.all()).find((outlet) => outlet.domain === name)
    if (stored === undefined) {
      return { outcome: OutletSwitchOutcome.Unknown, domain: name, state }
    }
    if (stored.state === state) {
      return { outcome: OutletSwitchOutcome.Unchanged, domain: name, state }
    }
    await this.outlets.setState(name, state)
    return { outcome: OutletSwitchOutcome.Changed, domain: name, state }
  }
}
