import type { NewsSearcher } from '../../../src/application/ports/news-searcher'
import type { SourceSwitchRepository } from '../../../src/application/ports/source-switch-repository'
import { SearchSources, type Source } from '../../../src/application/search/search-sources'
import { type RssSourceSettings, SourceKind, type TavilySourceSettings } from '../../../src/domain/news-source'
import { MemorySourceSwitches } from '../fakes/memory-source-switches'

/** The settings of an enabled Tavily source `id`, as the sources file of the repository has them, with `changes` laid over them. */
export function aTavilySource(id = 'tavily', changes: Partial<TavilySourceSettings> = {}): TavilySourceSettings {
  return { id, kind: SourceKind.Tavily, enabled: true, maxCandidates: 240, searchesPerRun: 12, domains: [], ...changes }
}

/** A source `id` that searches with `searcher`. */
export function aSource(searcher: NewsSearcher, id = 'tavily', changes: Partial<TavilySourceSettings> = {}): Source {
  return { settings: aTavilySource(id, changes), searcher }
}

/** A source `id` of the outlets' feeds (task 8.3), which has no budget of searches, read with `searcher`. */
export function aFeedsSource(searcher: NewsSearcher, id = 'rss', changes: Partial<RssSourceSettings> = {}): Source {
  return { settings: { id, kind: SourceKind.Rss, enabled: true, maxCandidates: 240, feeds: [], ...changes }, searcher }
}

/** The sources of a search, with no blocked domain and the switches in memory; logs nothing. */
export function sourcesOf(
  sources: readonly Source[],
  options: { readonly blocked?: readonly string[]; readonly switches?: SourceSwitchRepository } = {}
): SearchSources {
  return new SearchSources({
    sources,
    blocked: options.blocked ?? [],
    switches: options.switches ?? new MemorySourceSwitches(),
    log: { info: () => undefined, warn: () => undefined }
  })
}
