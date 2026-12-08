import type { FeedState } from '../../domain/feed-state'
import { isBlockedDomain, type RssFeed } from '../../domain/news-source'
import { FeedMissing, type Outlet, outletDomainOf, OutletState } from '../../domain/outlet'
import type { Clock } from '../ports/clock'
import type { FeedReader } from '../ports/feed-reader'
import type { FeedStateRepository } from '../ports/feed-state-repository'
import type { OutletRepository } from '../ports/outlet-repository'

/** Where a feed the source `rss` reads comes from. */
export const FeedOrigin = {
  /** The sources file. */
  File: 'file',
  /** A search. */
  Found: 'found',
  /** An administrator's `/feeds add`. */
  Hand: 'hand'
} as const

export type FeedOrigin = (typeof FeedOrigin)[keyof typeof FeedOrigin]

export interface ListedFeed {
  readonly domain: string
  readonly url: string
  readonly origin: FeedOrigin
  /** How it fared; absent for one never read. */
  readonly state?: FeedState
}

export interface FeedList {
  readonly feeds: readonly ListedFeed[]
  /** The active outlets with no feed, and why; no reason for one never searched. */
  readonly missing: readonly { readonly domain: string; readonly reason?: FeedMissing }[]
}

export const FeedChangeOutcome = {
  Added: 'added',
  Removed: 'removed',
  /** The address is not of the web. */
  Invalid: 'invalid',
  /** The domain is blocked, or never made an outlet. */
  Refused: 'refused',
  /** The sources file has the outlet's feed, which only the file changes. */
  InFile: 'inFile',
  NotAFeed: 'notAFeed',
  /** No outlet of the domain has a feed. */
  Unknown: 'unknown'
} as const

export type FeedChange =
  | { readonly outcome: typeof FeedChangeOutcome.Invalid }
  | {
      readonly outcome:
        | typeof FeedChangeOutcome.Refused
        | typeof FeedChangeOutcome.InFile
        | typeof FeedChangeOutcome.Removed
        | typeof FeedChangeOutcome.Unknown
      readonly domain: string
    }
  | { readonly outcome: typeof FeedChangeOutcome.NotAFeed; readonly domain: string; readonly reason: string }
  | {
      readonly outcome: typeof FeedChangeOutcome.Added
      readonly domain: string
      readonly items: number
      /** The outlet is switched off, so its feed is not read until it is switched on. */
      readonly off: boolean
    }

export interface ManageFeedsDependencies {
  /** The feeds of the sources file. */
  readonly owner: readonly RssFeed[]
  readonly outlets: Pick<OutletRepository, 'all' | 'save' | 'remove'>
  readonly states: Pick<FeedStateRepository, 'all' | 'answered'>
  readonly reader: FeedReader
  readonly clock: Clock
  /** The blocked domains and those never made an outlet: no feed of one is added. */
  readonly refused: readonly string[]
}

function webAddressOf(address: string): URL | undefined {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined
  } catch {
    return undefined
  }
}

/** The outlet with nothing said of a feed. */
function withoutFeed(outlet: Outlet): Outlet {
  const { domain, state, topics, keptRuns, addedAt, feedSearchedAt, addedByHand, switchedByHand, addedByRun } = outlet
  return {
    domain,
    state,
    topics,
    keptRuns,
    addedAt,
    ...(feedSearchedAt !== undefined && { feedSearchedAt }),
    ...(addedByHand !== undefined && { addedByHand }),
    ...(switchedByHand !== undefined && { switchedByHand }),
    ...(addedByRun !== undefined && { addedByRun })
  }
}

/** The feeds as an administrator sees and changes them (task 8.8): `/feeds`, `/feeds add` and `/feeds remove`. Throws `StoreFailed`. */
export class ManageFeeds {
  constructor(private readonly deps: ManageFeedsDependencies) {}

  async list(): Promise<FeedList> {
    const { owner, outlets, states } = this.deps
    const byUrl = new Map((await states.all()).map((state) => [state.url, state]))
    const listed = (domain: string, url: string, origin: FeedOrigin): ListedFeed => {
      const state = byUrl.get(url)
      return { domain, url, origin, ...(state !== undefined && { state }) }
    }
    const inFile = this.fileDomains()
    const others = (await outlets.all()).filter(
      ({ domain, state }) => state === OutletState.Active && !inFile.has(domain)
    )
    return {
      feeds: [
        ...owner.map(({ domain, url }) => listed(domain, url, FeedOrigin.File)),
        ...others.flatMap(({ domain, feedUrl, feedByHand }) =>
          feedUrl === undefined
            ? []
            : [listed(domain, feedUrl, feedByHand === true ? FeedOrigin.Hand : FeedOrigin.Found)]
        )
      ],
      missing: others
        .filter(({ feedUrl }) => feedUrl === undefined)
        .map(({ domain, feedMissing }) => ({ domain, ...(feedMissing !== undefined && { reason: feedMissing }) }))
    }
  }

  /** Stores the feed at `address` for the outlet of its domain, once it answers with a feed; it replaces one found before. */
  async add(address: string): Promise<FeedChange> {
    const { outlets, states, reader, clock, refused } = this.deps
    const url = webAddressOf(address)
    if (url === undefined) {
      return { outcome: FeedChangeOutcome.Invalid }
    }
    const domain = outletDomainOf(url.hostname)
    if (isBlockedDomain(url.hostname, refused)) {
      return { outcome: FeedChangeOutcome.Refused, domain }
    }
    if (this.fileDomains().has(domain)) {
      return { outcome: FeedChangeOutcome.InFile, domain }
    }
    const reading = await reader.read(url.toString())
    if ('reason' in reading) {
      return { outcome: FeedChangeOutcome.NotAFeed, domain, reason: reading.reason }
    }
    const outlet = (await this.outletOf(domain)) ?? this.outletByHand(domain)
    await outlets.save({ ...withoutFeed(outlet), feedUrl: url.toString(), feedByHand: true })
    await states.answered(url.toString(), reading.items, clock.now())
    const off = outlet.state === OutletState.Off
    return { outcome: FeedChangeOutcome.Added, domain, items: reading.items, off }
  }

  /** Takes the feed of the outlet of `host` out; no search brings it back. An outlet made only for the feed goes with it. */
  async remove(host: string): Promise<FeedChange> {
    const domain = outletDomainOf(host)
    if (this.fileDomains().has(domain)) {
      return { outcome: FeedChangeOutcome.InFile, domain }
    }
    const stored = await this.outletOf(domain)
    if (stored?.feedUrl === undefined) {
      return { outcome: FeedChangeOutcome.Unknown, domain }
    }
    if (stored.addedByHand === true && stored.keptRuns === 0) {
      await this.deps.outlets.remove([domain])
    } else {
      await this.deps.outlets.save({ ...withoutFeed(stored), feedMissing: FeedMissing.Removed })
    }
    return { outcome: FeedChangeOutcome.Removed, domain }
  }

  private fileDomains(): Set<string> {
    return new Set(this.deps.owner.map(({ domain }) => outletDomainOf(domain)))
  }

  private async outletOf(domain: string): Promise<Outlet | undefined> {
    return (await this.deps.outlets.all()).find((outlet) => outlet.domain === domain)
  }

  private outletByHand(domain: string): Outlet {
    const addedAt = this.deps.clock.now()
    return { domain, state: OutletState.Active, topics: [], keptRuns: 0, addedByHand: true, addedAt }
  }
}
