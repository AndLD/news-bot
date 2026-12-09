import type { OutletRepository } from '../../../src/application/ports/outlet-repository'
import type { FeedSearch, KeptOutlet, Outlet, OutletState } from '../../../src/domain/outlet'

/** The outlets the runs found, in memory; a store that is down fails every call. */
export class MemoryOutlets implements OutletRepository {
  down = false
  readonly outlets = new Map<string, Outlet>()

  constructor(outlets: readonly Outlet[] = []) {
    outlets.forEach((outlet) => this.outlets.set(outlet.domain, outlet))
  }

  all(): Promise<readonly Outlet[]> {
    return this.call(() => [...this.outlets.values()].sort((a, b) => a.domain.localeCompare(b.domain)))
  }

  add(outlets: readonly Outlet[]): Promise<void> {
    return this.call(() => {
      outlets
        .filter(({ domain }) => !this.outlets.has(domain))
        .forEach((outlet) => this.outlets.set(outlet.domain, outlet))
    })
  }

  save(outlet: Outlet): Promise<void> {
    return this.call(() => {
      this.outlets.set(outlet.domain, outlet)
    })
  }

  remove(domains: readonly string[]): Promise<void> {
    return this.call(() => {
      domains.forEach((domain) => this.outlets.delete(domain))
    })
  }

  setFeed(domain: string, change: FeedSearch | undefined, searchedAt: Date): Promise<void> {
    return this.call(() => {
      const stored = this.outlets.get(domain)
      if (stored === undefined || stored.feedByHand === true || stored.feedMissing === 'removed') {
        return
      }
      const { feedUrl, feedMissing, ...rest } = stored
      const kept = { ...(feedUrl !== undefined && { feedUrl }), ...(feedMissing !== undefined && { feedMissing }) }
      this.outlets.set(domain, { ...rest, ...(change ?? kept), feedSearchedAt: searchedAt })
    })
  }

  updateKept(kept: readonly KeptOutlet[]): Promise<void> {
    return this.call(() => {
      for (const { domain, runs, topics } of kept) {
        const stored = this.outlets.get(domain)
        if (stored !== undefined) {
          this.outlets.set(domain, { ...stored, keptRuns: runs, topics })
        }
      }
    })
  }

  setState(domain: string, state: OutletState): Promise<boolean> {
    return this.call(() => {
      const stored = this.outlets.get(domain)
      if (stored !== undefined) {
        this.outlets.set(domain, { ...stored, state, switchedByHand: true })
      }
      return stored !== undefined
    })
  }

  private call<T>(body: () => T): Promise<T> {
    return this.down ? Promise.reject(new Error('the store is down')) : Promise.resolve(body())
  }
}

/** An active outlet `domain` kept in `keptRuns` runs, with `changes` laid over it. */
export function anOutlet(domain: string, changes: Partial<Outlet> = {}): Outlet {
  return {
    domain,
    state: 'active',
    topics: ['economy'],
    keptRuns: 3,
    addedAt: new Date('2026-12-01T05:00:00Z'),
    ...changes
  }
}
