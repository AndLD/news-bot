import { getDomain } from 'tldts'

import { isBlockedDomain, type OutletSettings } from './news-source'

/** The state of an outlet the runs found (task 8.5): used by the sources, or switched off by an administrator and never added again. */
export const OutletState = {
  Active: 'active',
  Off: 'off'
} as const

export type OutletState = (typeof OutletState)[keyof typeof OutletState]

/** Why an outlet has no feed (I-20): the site refused the search's request, no feed was found, or an administrator removed it (8.8). */
export const FeedMissing = {
  None: 'none',
  Refused: 'refused',
  Removed: 'removed'
} as const

export type FeedMissing = (typeof FeedMissing)[keyof typeof FeedMissing]

/** What the search of an outlet's feed gives: its address, or why there is none. */
export type FeedSearch = { readonly feedUrl: string } | { readonly feedMissing: FeedMissing }

/** An outlet the runs found by the news they kept (task 8.5), as it is stored. */
export interface Outlet {
  /** The registrable domain of the hosts of its articles (I-21). */
  readonly domain: string
  readonly state: OutletState
  /** The topics (`topic` or `topic/part`) the model kept its news in, sorted. */
  readonly topics: readonly string[]
  /** In how many runs the model kept a piece of its news. */
  readonly keptRuns: number
  /** Its own feed, found by a search or added by an administrator; none when there is none. */
  readonly feedUrl?: string
  /** Why there is no feed; absent when there is one, or none was searched. */
  readonly feedMissing?: FeedMissing
  /** When its feed was last searched (task 8.8). */
  readonly feedSearchedAt?: Date
  /** The feed was added by an administrator, so no search replaces it. */
  readonly feedByHand?: boolean
  /** An administrator's `/feeds add` made the outlet: it takes none of the places of those the runs add. */
  readonly addedByHand?: boolean
  /** An administrator switched the outlet off or on (task 6.17). */
  readonly switchedByHand?: boolean
  /** The id of the run that added the outlet (task 6.17); absent from those added by hand, merged, or added before it was recorded. */
  readonly addedByRun?: string
  readonly addedAt: Date
}

/** The host of the kept news of the recorded runs: the runs that kept a piece of its news, and the topics of those. */
export interface KeptHost {
  readonly domain: string
  readonly runIds: readonly string[]
  readonly topics: readonly string[]
}

/** How an outlet's news fared in the recorded runs: the runs in which the model kept a piece of its news, and the topics of those. */
export interface KeptOutlet {
  readonly domain: string
  readonly runs: number
  readonly topics: readonly string[]
}

/**
 * The domain an outlet is known by (I-21): the registrable domain of a host by the public suffix list, its private section included (so
 * `co.ua` or `blogspot.com` is no outlet); a host that has none, such as an address in numbers, in lower case without `www.`.
 */
export function outletDomainOf(host: string): string {
  const name = host.toLowerCase().replace(/^www\./, '')
  return getDomain(name, { allowPrivateDomains: true }) ?? name
}

/** The outlets whose feed the sources file lists (I-28): only the file changes those feeds, so no search looks for them. */
export function fileFeedOutletsOf(feeds: readonly { readonly domain: string }[]): ReadonlySet<string> {
  return new Set(feeds.map(({ domain }) => outletDomainOf(domain)))
}

/** One entry for each outlet, the hosts of its domain taken as one: the runs and topics of each added up. */
export function mergeKeptOutlets(kept: readonly KeptHost[]): KeptOutlet[] {
  const byDomain = new Map<string, { runIds: Set<string>; topics: Set<string> }>()
  for (const { domain, runIds, topics } of kept) {
    const key = outletDomainOf(domain)
    const entry = byDomain.get(key) ?? { runIds: new Set<string>(), topics: new Set<string>() }
    runIds.forEach((runId) => entry.runIds.add(runId))
    topics.forEach((topic) => entry.topics.add(topic))
    byDomain.set(key, entry)
  }
  return [...byDomain].map(([domain, { runIds, topics }]) => ({
    domain,
    runs: runIds.size,
    topics: [...topics].sort()
  }))
}

/**
 * The outlets a run adds (task 8.5): those kept in at least `minKeptRuns` runs that are not stored yet (an outlet switched off stays stored,
 * so it is never added again), not blocked and not of `neverAdd` (I-21), the most kept first (then by domain), as many as the cap leaves room
 * for.
 */
export function outletsToAdd(
  kept: readonly KeptOutlet[],
  stored: readonly Outlet[],
  blocked: readonly string[],
  settings: Pick<OutletSettings, 'minKeptRuns' | 'maxAdded' | 'neverAdd'>
): KeptOutlet[] {
  const known = new Set(stored.map(({ domain }) => domain))
  const room = Math.max(0, settings.maxAdded - stored.filter(({ addedByHand }) => addedByHand !== true).length)
  return kept
    .filter(
      ({ domain, runs }) =>
        runs >= settings.minKeptRuns &&
        !known.has(domain) &&
        !isBlockedDomain(domain, [...blocked, ...settings.neverAdd])
    )
    .sort((first, second) => second.runs - first.runs || first.domain.localeCompare(second.domain))
    .slice(0, room)
}

/** The stored outlets and the hosts of the kept news, of every recorded run and of every one but the run that is cleared (task 6.17). */
export interface OutletsOfRun {
  readonly stored: readonly Outlet[]
  readonly kept: readonly KeptHost[]
  readonly keptByOthers: readonly KeptHost[]
}

/** What clearing a run does to the outlets (task 6.17). */
export interface OutletsWithoutRun {
  /** The domains of the outlets the run added that go with it. */
  readonly removed: readonly string[]
  /** The domains of the outlets the run added that stay. */
  readonly staying: readonly string[]
  /** How often each outlet that stays was kept in the other runs, and in which topics; only of those this changes. */
  readonly counted: readonly KeptOutlet[]
}

/** Whether an administrator changed the outlet: switched it, or added or removed its feed. */
function isChangedByHand({ switchedByHand, feedByHand, feedMissing }: Outlet): boolean {
  return switchedByHand === true || feedByHand === true || feedMissing === FeedMissing.Removed
}

/**
 * The outlets as they are without the run `runId` (task 6.17). Those it added go, but for one an administrator has changed since and one the
 * other runs alone would have added. The counts and topics of the others are those of the records of the other runs; an outlet that only the
 * cleared run kept is in none, and one no record speaks of is left as it is.
 */
export function outletsWithoutRun(
  runId: string,
  { stored, kept, keptByOthers }: OutletsOfRun,
  blocked: readonly string[],
  settings: Pick<OutletSettings, 'minKeptRuns' | 'maxAdded' | 'neverAdd'>
): OutletsWithoutRun {
  const added = stored.filter(({ addedByRun }) => addedByRun === runId)
  const unchanged = added.filter((outlet) => !isChangedByHand(outlet))
  const others = mergeKeptOutlets(keptByOthers)
  const withoutThem = stored.filter((outlet) => !unchanged.includes(outlet))
  const addedAnyway = new Set(outletsToAdd(others, withoutThem, blocked, settings).map(({ domain }) => domain))
  const removed = new Set(unchanged.map(({ domain }) => domain).filter((domain) => !addedAnyway.has(domain)))
  const countsOfOthers = new Map(others.map((outlet) => [outlet.domain, outlet]))
  const keptByRun = new Set(
    kept.filter(({ runIds }) => runIds.includes(runId)).map(({ domain }) => outletDomainOf(domain))
  )
  return {
    removed: [...removed],
    staying: added.map(({ domain }) => domain).filter((domain) => !removed.has(domain)),
    counted: stored
      .filter(({ domain }) => !removed.has(domain))
      .flatMap((outlet) => {
        const { domain } = outlet
        const count =
          countsOfOthers.get(domain) ?? (keptByRun.has(domain) ? { domain, runs: 0, topics: [] } : undefined)
        return count === undefined || isCounted(outlet, count) ? [] : [count]
      })
  }
}

function isCounted({ keptRuns, topics }: Outlet, count: KeptOutlet): boolean {
  return (
    keptRuns === count.runs &&
    topics.length === count.topics.length &&
    topics.every((topic, index) => topic === count.topics[index])
  )
}

/** An outlet that replaces the stored outlets of one registrable domain, and the domains they were stored by. */
export interface MergedOutlet {
  readonly merged: Outlet
  readonly from: readonly string[]
}

/**
 * The one outlet of the stored outlets of a registrable domain `domain`: switched off if any of them is, their topics together, the most runs
 * one of them was kept in (the next run counts the runs of all from the records), the earliest day, and one feed: that of the domain itself,
 * else of the one kept most. It is no longer the outlet of the run that added one of them, so clearing that run leaves it (task 6.17).
 */
function mergedOutlet(domain: string, outlets: readonly [Outlet, ...Outlet[]]): Outlet {
  const ranked = [...outlets].sort(
    (first, second) =>
      Number(second.domain === domain) - Number(first.domain === domain) || second.keptRuns - first.keptRuns
  )
  const feedUrl = ranked.find((outlet) => outlet.feedUrl !== undefined)?.feedUrl
  const feedMissing = ranked.find((outlet) => outlet.feedMissing !== undefined)?.feedMissing
  const isOff = outlets.some(({ state }) => state === OutletState.Off)
  return {
    domain,
    state: isOff ? OutletState.Off : OutletState.Active,
    topics: [...new Set(outlets.flatMap(({ topics }) => topics))].sort(),
    keptRuns: Math.max(...outlets.map(({ keptRuns }) => keptRuns)),
    ...(feedUrl !== undefined ? { feedUrl } : feedMissing !== undefined && { feedMissing }),
    addedAt: new Date(Math.min(...outlets.map(({ addedAt }) => addedAt.getTime())))
  }
}

/** The merges the stored outlets need to be one for each registrable domain (I-21); none for outlets that are so already. */
export function mergedOutlets(stored: readonly Outlet[]): MergedOutlet[] {
  const byDomain = new Map<string, [Outlet, ...Outlet[]]>()
  for (const outlet of stored) {
    const domain = outletDomainOf(outlet.domain)
    const group = byDomain.get(domain)
    if (group === undefined) {
      byDomain.set(domain, [outlet])
    } else {
      group.push(outlet)
    }
  }
  return [...byDomain]
    .filter(([domain, outlets]) => outlets.length > 1 || outlets[0].domain !== domain)
    .map(([domain, outlets]) => ({
      merged: mergedOutlet(domain, outlets),
      from: outlets.map((outlet) => outlet.domain)
    }))
}

const WEEK_MS = 7 * 24 * 60 * 60_000

/** The moment a week before `now`. */
export function weekBefore(now: Date): Date {
  return new Date(now.getTime() - WEEK_MS)
}

/** Whether a search may give the outlet a feed (task 8.8): an active one with none, or whose feed failed lately, none of an administrator's. */
export function needsFeedSearch(outlet: Outlet, feedFailedLately: boolean): boolean {
  return (
    outlet.state === OutletState.Active &&
    outlet.feedByHand !== true &&
    outlet.feedMissing !== FeedMissing.Removed &&
    (outlet.feedUrl === undefined || feedFailedLately)
  )
}

/** Whether a week has passed since the outlet's feed was searched, or it never was. */
export function isFeedSearchDue({ feedSearchedAt }: Outlet, now: Date): boolean {
  return feedSearchedAt === undefined || feedSearchedAt <= weekBefore(now)
}
