import { isBlockedDomain } from './news-source'

/** The state of an outlet the runs found (task 8.5): used by the sources, or switched off by an administrator and never added again. */
export const OutletState = {
  Active: 'active',
  Off: 'off'
} as const

export type OutletState = (typeof OutletState)[keyof typeof OutletState]

/** An outlet the runs found by the news they kept (task 8.5), as it is stored. */
export interface Outlet {
  /** The host of its articles, without `www.`. */
  readonly domain: string
  readonly state: OutletState
  /** The topics (`topic` or `topic/part`) the model kept its news in, sorted. */
  readonly topics: readonly string[]
  /** In how many runs the model kept a piece of its news. */
  readonly keptRuns: number
  /** Its own feed, found once when it was added; none when its homepage named none and `/rss` and `/feed` are not feeds. */
  readonly feedUrl?: string
  readonly addedAt: Date
}

/** How an outlet's news fared in the recorded runs: the runs in which the model kept a piece of its news, and the topics of those. */
export interface KeptOutlet {
  readonly domain: string
  readonly runs: number
  readonly topics: readonly string[]
}

/** The settings of the outlets the runs find, from the sources file. */
export interface OutletSettings {
  /** In how many runs the model must keep an outlet's news before it is added: 3 unless the file sets another. */
  readonly minKeptRuns: number
  /** The most outlets the runs add, those switched off included: 30 unless the file sets another. */
  readonly maxAdded: number
  /** Whether a new outlet's feed is looked for on its homepage: on unless the file turns it off. */
  readonly findFeeds: boolean
}

/** The domain an outlet is known by: the host in lower case, without `www.`. */
export function outletDomainOf(host: string): string {
  return host.toLowerCase().replace(/^www\./, '')
}

/** One entry for each outlet, its hosts with and without `www.` taken as one: the runs and topics of each added up. */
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
 * so it is never added again) and not blocked, the most kept first (then by domain), as many as the cap leaves room for.
 */
export function outletsToAdd(
  kept: readonly KeptOutlet[],
  stored: readonly Outlet[],
  blocked: readonly string[],
  settings: Pick<OutletSettings, 'minKeptRuns' | 'maxAdded'>
): KeptOutlet[] {
  const known = new Set(stored.map(({ domain }) => domain))
  const room = Math.max(0, settings.maxAdded - stored.length)
  return kept
    .filter(
      ({ domain, runs }) => runs >= settings.minKeptRuns && !known.has(domain) && !isBlockedDomain(domain, blocked)
    )
    .sort((first, second) => second.runs - first.runs || first.domain.localeCompare(second.domain))
    .slice(0, room)
}
