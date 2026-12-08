import { mergeFoundNews, type SourceAnswer } from '../../domain/merge-found-news'
import type { NewsCandidate } from '../../domain/news-candidate'
import {
  candidatesPerQuery,
  searchBudgetOf,
  type SourceFailure,
  type SourceSettings,
  type SourceState,
  sourceStateOf
} from '../../domain/news-source'
import type { TimeWindow } from '../../domain/time-window'
import { SearchFailed } from '../errors/search-failed'
import type { NewsSearcher } from '../ports/news-searcher'
import type { SourceSwitchRepository } from '../ports/source-switch-repository'

/** A source of the sources file with the search of its kind. */
export interface Source {
  readonly settings: SourceSettings
  readonly searcher: NewsSearcher
}

/** The part of the logger the sources write to. */
export interface SearchSourcesLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface SearchSourcesDependencies {
  /** The sources of the file, in its order. */
  readonly sources: readonly Source[]
  /** The domains no source ever uses. */
  readonly blocked: readonly string[]
  readonly switches: SourceSwitchRepository
  readonly log: SearchSourcesLog
}

/** What a switch of a source from the admin bot did. */
export const SourceSwitchOutcome = {
  /** No source of the file has the id. */
  Unknown: 'unknown',
  Changed: 'changed',
  /** The source was already in that state, from the same origin. */
  Unchanged: 'unchanged'
} as const

export type SourceSwitchOutcome = (typeof SourceSwitchOutcome)[keyof typeof SourceSwitchOutcome]

export type SourceSwitchResult =
  | {
      readonly outcome: typeof SourceSwitchOutcome.Unknown
      readonly sourceId: string
      readonly known: readonly string[]
    }
  | {
      readonly outcome: typeof SourceSwitchOutcome.Changed | typeof SourceSwitchOutcome.Unchanged
      readonly state: SourceState
    }

/**
 * The sources of the news search (task 8.1): the file's sources, each enabled or not by the file, unless an administrator switched it from
 * the admin bot. The switches are read at the start of each run, so a switch needs no restart.
 */
export class SearchSources {
  constructor(private readonly deps: SearchSourcesDependencies) {}

  /** Every source of the file, in its order, with its state. Throws `StoreFailed`. */
  async states(): Promise<SourceState[]> {
    const stored = await this.deps.switches.read()
    return this.deps.sources.map(({ settings }) => sourceStateOf(settings, stored.get(settings.id)))
  }

  /** Switches the source `sourceId` on or off over the file's value. Throws `StoreFailed`. */
  async switchTo(sourceId: string, enabled: boolean): Promise<SourceSwitchResult> {
    const source = this.find(sourceId)
    if (source === undefined) {
      return this.unknown(sourceId)
    }
    const stored = (await this.deps.switches.read()).get(sourceId)
    if (stored === enabled) {
      return { outcome: SourceSwitchOutcome.Unchanged, state: sourceStateOf(source.settings, stored) }
    }
    await this.deps.switches.save(sourceId, enabled)
    return { outcome: SourceSwitchOutcome.Changed, state: sourceStateOf(source.settings, enabled) }
  }

  /** Brings the file's value of the source `sourceId` back. Throws `StoreFailed`. */
  async reset(sourceId: string): Promise<SourceSwitchResult> {
    const source = this.find(sourceId)
    if (source === undefined) {
      return this.unknown(sourceId)
    }
    const cleared = await this.deps.switches.clear(sourceId)
    return {
      outcome: cleared ? SourceSwitchOutcome.Changed : SourceSwitchOutcome.Unchanged,
      state: sourceStateOf(source.settings, undefined)
    }
  }

  /** The sources of a run of `queries` searches (the queries of the criteria and those of the fixed items): the enabled ones, read now. Throws `StoreFailed`. */
  async forRun(queries: number): Promise<RunSources> {
    const stored = await this.deps.switches.read()
    const enabled = this.deps.sources.filter(({ settings }) => sourceStateOf(settings, stored.get(settings.id)).enabled)
    return new RunSources(enabled, queries, this.deps.blocked, this.deps.log)
  }

  private find(sourceId: string): Source | undefined {
    return this.deps.sources.find(({ settings }) => settings.id === sourceId)
  }

  private unknown(sourceId: string): SourceSwitchResult {
    return {
      outcome: SourceSwitchOutcome.Unknown,
      sourceId,
      known: this.deps.sources.map(({ settings }) => settings.id)
    }
  }
}

/**
 * The enabled sources of one run. Every source still answering is asked each query; a source that fails is logged and asked no more in the
 * run, and the run goes on with the others. A query fails only when every enabled source has failed, or when no source is enabled.
 */
export class RunSources {
  private readonly answering: Source[] = []
  private readonly failed: SourceFailure[] = []
  private readonly noneEnabled: boolean

  constructor(
    enabled: readonly Source[],
    private readonly queries: number,
    private readonly blocked: readonly string[],
    private readonly log: SearchSourcesLog
  ) {
    for (const source of enabled) {
      const budget = searchBudgetOf(source.settings)
      if (budget !== undefined && queries > budget) {
        this.fail(
          source,
          `the run needs ${String(queries)} searches (the queries of the criteria and the fixed items' own), more than the ${String(budget)} it may make a run`
        )
      } else {
        this.answering.push(source)
      }
    }
    this.noneEnabled = enabled.length === 0
  }

  /** The sources that failed so far, in the order they failed. */
  failures(): readonly SourceFailure[] {
    return [...this.failed]
  }

  /**
   * The candidates of `query` from every source still answering, merged: one for each link, with the sources that found it. `terms` are the
   * words a source that cannot search matches instead (task 8.3); `sourceIds`, when not empty, limit the sources asked to those (a fixed
   * item's search, task 8.7). Throws `SearchFailed` when no source is enabled or every one has failed, or when none of `sourceIds` answers.
   */
  async search(
    query: string,
    window: TimeWindow,
    terms: readonly string[] = [],
    sourceIds: readonly string[] = []
  ): Promise<NewsCandidate[]> {
    this.expectAnswering()
    const asked = this.answering.filter(({ settings }) => sourceIds.length === 0 || sourceIds.includes(settings.id))
    if (asked.length === 0) {
      throw new SearchFailed(`none of the sources ${sourceIds.join(', ')} is enabled and answering`)
    }
    const answers = await Promise.allSettled(asked.map(({ searcher }) => searcher.search(query, window, terms)))
    const answered: SourceAnswer[] = []
    answers.forEach((answer, index) => {
      const source = asked[index] as Source
      if (answer.status === 'fulfilled') {
        const share = candidatesPerQuery(source.settings.maxCandidates, this.queries)
        const cut = answer.value.length - share
        if (cut > 0) {
          this.log.info({ source: source.settings.id, query, cut, share }, 'a source found more than its share')
        }
        answered.push({ sourceId: source.settings.id, found: answer.value.slice(0, share) })
      } else {
        this.answering.splice(this.answering.indexOf(source), 1)
        this.fail(source, reasonOf(answer.reason), answer.reason)
      }
    })
    this.expectAnswering()
    return mergeFoundNews(answered, this.blocked)
  }

  private expectAnswering(): void {
    if (this.noneEnabled) {
      throw new SearchFailed('no source of the news is enabled')
    }
    if (this.answering.length === 0) {
      throw new SearchFailed(
        `every enabled source failed: ${this.failed.map(({ sourceId, reason }) => `${sourceId}: ${reason}`).join('; ')}`
      )
    }
  }

  private fail(source: Source, reason: string, error?: unknown): void {
    this.failed.push({ sourceId: source.settings.id, reason })
    this.log.warn({ source: source.settings.id, err: error, reason }, 'a source of the news search failed')
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof SearchFailed) {
    return error.reason
  }
  return error instanceof Error ? error.message : String(error)
}
