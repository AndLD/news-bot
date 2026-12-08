import { type Outlet, outletDomainOf, OutletState } from '../../domain/outlet'
import { isBlockedDomain, type RssFeed } from '../../domain/news-source'
import type { OutletRepository } from '../ports/outlet-repository'

/** The part of the logger the active outlets write to. */
export interface ActiveOutletsLog {
  warn(fields: object, message: string): void
}

/**
 * The active outlets as the sources use them in a run (task 8.5): Tavily's domains and the feeds of the `rss` source, beside the owner's.
 * The outlets only add to the owner's lists, so a store that cannot be read gives none, logged, and the run goes on with the owner's.
 */
export class ActiveOutlets {
  constructor(
    private readonly outlets: Pick<OutletRepository, 'all'>,
    private readonly blocked: readonly string[],
    private readonly log: ActiveOutletsLog
  ) {}

  /** The owner's domains, then the active outlets' that are not among them. */
  async domains(owner: readonly string[]): Promise<string[]> {
    return [...new Set([...owner, ...(await this.active()).map(({ domain }) => domain)])]
  }

  /** The owner's feeds, then the feeds of the active outlets whose domain has none of the owner's. */
  async feeds(owner: readonly RssFeed[]): Promise<RssFeed[]> {
    const named = new Set(owner.map(({ domain }) => outletDomainOf(domain)))
    const found = (await this.active()).flatMap(({ domain, feedUrl }) =>
      feedUrl === undefined || named.has(domain) ? [] : [{ domain, url: feedUrl }]
    )
    return [...owner, ...found]
  }

  private async active(): Promise<Outlet[]> {
    try {
      return (await this.outlets.all()).filter(
        ({ domain, state }) => state === OutletState.Active && !isBlockedDomain(domain, this.blocked)
      )
    } catch (error) {
      this.log.warn({ err: error }, 'the outlets could not be read; the run uses the owner’s lists alone')
      return []
    }
  }
}
