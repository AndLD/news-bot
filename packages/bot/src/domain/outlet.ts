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
  readonly addedAt: Date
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

/** One entry for each outlet, the hosts of its domain taken as one: the runs and topics of each added up. */
export function mergeKeptOutlets(
  kept: readonly { readonly domain: string; readonly runIds: readonly string[]; readonly topics: readonly string[] }[]
): KeptOutlet[] {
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

/** An outlet that replaces the stored outlets of one registrable domain, and the domains they were stored by. */
export interface MergedOutlet {
  readonly merged: Outlet
  readonly from: readonly string[]
}

/**
 * The one outlet of the stored outlets of a registrable domain `domain`: switched off if any of them is, their topics together, the most runs
 * one of them was kept in (the next run counts the runs of all from the records), the earliest day, and one feed: that of the domain itself,
 * else of the one kept most.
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
