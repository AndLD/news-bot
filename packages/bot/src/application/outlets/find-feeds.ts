import { hasFailedSince } from '../../domain/feed-state'
import { isBlockedDomain } from '../../domain/news-source'
import {
  type FeedSearch,
  fileFeedOutletsOf,
  isFeedSearchDue,
  needsFeedSearch,
  type Outlet,
  weekBefore
} from '../../domain/outlet'
import type { Clock } from '../ports/clock'
import type { FeedFinder } from '../ports/feed-finder'
import type { FeedStateRepository } from '../ports/feed-state-repository'
import type { OutletRepository } from '../ports/outlet-repository'

/** The part of the logger the search of feeds writes to. */
export interface FindFeedsLog {
  info(fields: object, message: string): void
}

export interface FindFeedsDependencies {
  readonly outlets: Pick<OutletRepository, 'all' | 'setFeed'>
  readonly states: Pick<FeedStateRepository, 'all'>
  readonly finder: FeedFinder
  readonly clock: Clock
  readonly blocked: readonly string[]
  /** The feeds of the sources file: their outlets are never searched (I-28). */
  readonly fileFeeds: readonly { readonly domain: string }[]
  readonly log: FindFeedsLog
}

/** What one search of the feeds of the stored outlets did: how many it searched, and the domains it found a feed for. */
export interface FeedSearchPass {
  readonly searched: number
  readonly found: readonly string[]
}

/**
 * The one place that searches feeds (task 8.8): for an outlet a run adds, and for the stored active outlets that need one (no feed, or one that
 * failed in the last week), once a week each or when an administrator asks. A feed that works is not replaced, nor one an administrator added or
 * removed. An outlet whose feed the sources file lists is never searched (I-28): the file's feed is the one read; once the file drops it, the outlet
 * is searched again. One search of the stored outlets works at a time. Throws `StoreFailed`.
 */
export class FindFeeds {
  private working = false
  private readonly inFile: ReadonlySet<string>

  constructor(private readonly deps: FindFeedsDependencies) {
    this.inFile = fileFeedOutletsOf(deps.fileFeeds)
  }

  /** What the search of the feed of the outlet `domain` gives, with when it was made; nothing for an outlet of the sources file. */
  async search(domain: string): Promise<(FeedSearch & { readonly feedSearchedAt: Date }) | undefined> {
    if (this.inFile.has(domain)) {
      return undefined
    }
    return this.find(domain)
  }

  /** Searches the outlets not searched for a week; none while another search works. */
  due(): Promise<FeedSearchPass | undefined> {
    return this.pass((outlet, now) => isFeedSearchDue(outlet, now))
  }

  /** Searches every outlet that needs a feed; none while another search works. */
  all(): Promise<FeedSearchPass | undefined> {
    return this.pass(() => true)
  }

  private async pass(chosen: (outlet: Outlet, now: Date) => boolean): Promise<FeedSearchPass | undefined> {
    if (this.working) {
      return undefined
    }
    this.working = true
    try {
      return await this.searchStored(chosen)
    } finally {
      this.working = false
    }
  }

  private async searchStored(chosen: (outlet: Outlet, now: Date) => boolean): Promise<FeedSearchPass> {
    const { outlets, states, blocked, clock, log } = this.deps
    const now = clock.now()
    const byUrl = new Map((await states.all()).map((state) => [state.url, state]))
    const wanted = (await outlets.all()).filter(
      (outlet) =>
        !isBlockedDomain(outlet.domain, blocked) &&
        !this.inFile.has(outlet.domain) &&
        needsFeedSearch(outlet, hasFailedSince(byUrl.get(outlet.feedUrl ?? ''), weekBefore(now))) &&
        chosen(outlet, now)
    )
    const found: string[] = []
    for (const { domain, feedUrl } of wanted) {
      const { feedSearchedAt, ...search } = await this.find(domain)
      if ('feedUrl' in search) {
        found.push(domain)
      }
      // A search that finds nothing leaves the address of a feed that failed, which may answer again
      const change = 'feedUrl' in search || feedUrl === undefined ? search : undefined
      await outlets.setFeed(domain, change, feedSearchedAt)
    }
    if (wanted.length > 0) {
      log.info({ searched: wanted.length, found }, 'the feeds of the outlets were searched')
    }
    return { searched: wanted.length, found }
  }

  private async find(domain: string): Promise<FeedSearch & { readonly feedSearchedAt: Date }> {
    const found = await this.deps.finder.find(domain)
    return { ...found, feedSearchedAt: this.deps.clock.now() }
  }
}
