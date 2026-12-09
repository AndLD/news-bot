/** The kinds of the sources of the news search (task 8.1): Tavily, Google News' RSS feed (8.2) and the outlets' own RSS feeds (8.3). */
export const SourceKind = {
  Tavily: 'tavily',
  GoogleNewsRss: 'google-news-rss',
  Rss: 'rss'
} as const

export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind]

/** What every source of the sources file has. */
interface SourceSettingsBase {
  /** Lower-case letters, digits and hyphens; the id that `foundBy`, `/breakdown` and `/source` name. */
  readonly id: string
  /** Whether a run asks the source, unless an administrator switched it from the admin bot. */
  readonly enabled: boolean
  /** The most candidates the source gives a run, shared evenly by its queries: it keeps the model's selection request within its free tier. */
  readonly maxCandidates: number
}

/** The language of the results Tavily is asked for (issue I-9). */
export interface SearchLanguage {
  /** The language's code, such as `uk`: Tavily prefers results in it. */
  readonly code: string
  /** Whether Tavily keeps only the results in the language, rather than preferring them. */
  readonly strict: boolean
}

/** Tavily, the web search in its news topic (design record 0001). */
export interface TavilySourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.Tavily
  /** The budget of searches a run: a run whose criteria have more queries does not ask the source. */
  readonly searchesPerRun: number
  /** The outlets Tavily searches (issue I-9); none searches every outlet. */
  readonly domains: readonly string[]
  /** The language of the results; none asks for no language. */
  readonly language?: SearchLanguage
}

/** The edition of Google News a search reads: its `hl`, `gl` and `ceid` parameters, such as `uk`, `UA` and `UA:uk` for the Ukrainian one. */
export interface GoogleNewsEdition {
  readonly hl: string
  readonly gl: string
  readonly ceid: string
}

/** The search of Google News' RSS feed (task 8.2): an unofficial feed whose terms record 0001 states, one request a query. */
export interface GoogleNewsRssSourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.GoogleNewsRss
  /** The budget of requests a run: a run whose criteria have more queries does not ask the source. */
  readonly searchesPerRun: number
  readonly edition: GoogleNewsEdition
  /** The address of the feed's search, `https://news.google.com/rss/search` unless a test points it at a stub. */
  readonly url: string
  /** The shortest time between two requests of a run, in milliseconds: 2000 unless the file sets another. */
  readonly requestSpacingMs: number
}

/** An outlet's own feed, RSS 2.0 or Atom: the outlet's domain, which names it in `foundBy` (`rss:<domain>`), and the feed's address. */
export interface RssFeed {
  readonly domain: string
  readonly url: string
}

/**
 * The outlets' own feeds (task 8.3): no search, so each run reads every feed once and keeps the items of its window that have a word of a
 * query's terms. It has no budget of searches.
 */
export interface RssSourceSettings extends SourceSettingsBase {
  readonly kind: typeof SourceKind.Rss
  /** The feeds the owner lists; 8.5 adds the feeds of the outlets the runs find. */
  readonly feeds: readonly RssFeed[]
}

/** One source of the sources file, with the settings of its kind. */
export type SourceSettings = TavilySourceSettings | GoogleNewsRssSourceSettings | RssSourceSettings

/** The budget of searches a run of the source, or none for a source that does not search (the outlets' feeds). */
export function searchBudgetOf(settings: SourceSettings): number | undefined {
  return settings.kind === SourceKind.Rss ? undefined : settings.searchesPerRun
}

/** The id that names an outlet's feed in `foundBy` and `/breakdown`: `rss:<domain>`. */
export function feedSourceIdOf(domain: string): string {
  return `rss:${domain}`
}

/** The settings of the outlets the runs find, from the sources file. */
export interface OutletSettings {
  /** In how many runs the model must keep an outlet's news before it is added: 3 unless the file sets another. */
  readonly minKeptRuns: number
  /** The most outlets the runs add, those switched off included: 30 unless the file sets another. */
  readonly maxAdded: number
  /** Whether a new outlet's feed is looked for on its homepage: on unless the file turns it off. */
  readonly findFeeds: boolean
  /** Domains never made an outlet, an aggregator's say: their news still comes with the search (I-21). */
  readonly neverAdd: readonly string[]
}

/** The file of the sources the owner edits (`config/sources.json`). */
export interface SourcesFile {
  readonly sources: readonly SourceSettings[]
  /** Domains that no source ever uses: a candidate from one of them, or from one of its subdomains, is dropped as it is found. */
  readonly blocked: readonly string[]
  /** The outlets the runs find (task 8.5). */
  readonly outlets: OutletSettings
}

/** Where the state of a source comes from: the sources file, or an administrator's switch stored over it. */
export const SourceStateOrigin = {
  File: 'file',
  Admin: 'admin'
} as const

export type SourceStateOrigin = (typeof SourceStateOrigin)[keyof typeof SourceStateOrigin]

/** A source as a run sees it: its settings, whether it is enabled, and where that comes from. */
export interface SourceState {
  readonly id: string
  readonly kind: SourceKind
  readonly enabled: boolean
  readonly from: SourceStateOrigin
}

/** A source that failed in a run, and why: the run went on with the others. */
export interface SourceFailure {
  readonly sourceId: string
  readonly reason: string
}

/** The state of a source: the switch an administrator stored over it, else the file's value. */
export function sourceStateOf(settings: SourceSettings, stored: boolean | undefined): SourceState {
  return stored === undefined
    ? { id: settings.id, kind: settings.kind, enabled: settings.enabled, from: SourceStateOrigin.File }
    : { id: settings.id, kind: settings.kind, enabled: stored, from: SourceStateOrigin.Admin }
}

/** The most candidates a source gives one query of a run of `queries` queries: its cap shared evenly, at least one. */
export function candidatesPerQuery(maxCandidates: number, queries: number): number {
  return Math.max(1, Math.floor(maxCandidates / Math.max(1, queries)))
}

/** Whether `domain` is one of the blocked domains, or a subdomain of one. */
export function isBlockedDomain(domain: string, blocked: readonly string[]): boolean {
  const host = domain.toLowerCase().replace(/^www\./, '')
  return blocked.some((name) => host === name || host.endsWith(`.${name}`))
}
