import { type FixedItemsOfRun, NO_FIXED_ITEMS } from '../../domain/fixed-item'
import { takeNewsItem } from '../../domain/news-item'
import { normalizeLink } from '../../domain/normalize-link'
import type { NewsCandidate } from '../../domain/news-candidate'
import { nextTimeWindow } from '../../domain/next-time-window'
import { type SearchCriteria, withFixedItemSubjects } from '../../domain/search-criteria'
import type { RunTrigger } from '../../domain/run-trigger'
import type { FinishedSearchRun } from '../../domain/search-run'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../domain/search-run'
import { searchQueriesOf } from '../../domain/search-query'
import type { TimeWindow } from '../../domain/time-window'
import type { FindOutlets } from '../outlets/find-outlets'
import type { DeduplicateEvents } from '../deduplication/deduplicate-events'
import type { DropKnownLinks } from '../deduplication/drop-known-links'
import type { FillFixedItems } from '../fixed-items/fill-fixed-items'
import type { Clock } from '../ports/clock'
import type { IdGenerator } from '../ports/id-generator'
import type { NewsItemRepository } from '../ports/news-item-repository'
import type { SearchRunRepository } from '../ports/search-run-repository'
import type { SelectNews } from '../selection/select-news'
import { CandidateFates } from './candidate-fates'
import { ModelLaterTries, type ModelLaterTriesLog, type ModelLaterTriesSettings, ModelStage } from './model-later-tries'
import type { RecordCandidates } from './record-candidates'
import type { RunSources, SearchSources } from './search-sources'

export interface RunSearchDependencies {
  /** The sources of the news: a run asks each enabled one every query (task 8.1). */
  readonly sources: Pick<SearchSources, 'forRun'>
  readonly selectNews: Pick<SelectNews, 'select'>
  readonly dropKnownLinks: Pick<DropKnownLinks, 'drop'>
  readonly deduplicateEvents: Pick<DeduplicateEvents, 'deduplicate'>
  readonly items: Pick<NewsItemRepository, 'addNew'>
  readonly runs: SearchRunRepository
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly criteria: SearchCriteria
  readonly lookBackHours: number
  /** Records the candidates of each run and what became of them (issue I-11); without it, a run records none. */
  readonly recordCandidates?: Pick<RecordCandidates, 'record'>
  /** Finds the outlets of the news the runs keep from those records, once they are recorded (task 8.5); without it, a run adds none. */
  readonly findOutlets?: Pick<FindOutlets, 'update'>
  /** Fills the fixed items of the topics once a run (task 8.6); without it, a run has none. */
  readonly fixedItems?: Pick<FillFixedItems, 'fill' | 'searchesOn'>
  /** Tries the selection and the deduplication again later when no model is available (I-35); without it, such a run fails at once. */
  readonly modelLaterTries?: ModelLaterTriesSettings
  /** Where the later tries are logged. */
  readonly log?: ModelLaterTriesLog
}

const NO_LATER_TRIES: ModelLaterTriesSettings = { waitsMs: [], sleep: () => Promise.resolve() }
const NO_LOG: ModelLaterTriesLog = { warn: () => undefined }

/**
 * One search run (record 0001 gives the order): the window from the last successful run, a search of every enabled source for every
 * short query of every placement (issue I-9), merged so that each link is one candidate with the sources that found it (task 8.1), the links
 * already known dropped, the selection, the deduplication by event, the news items stored, the run recorded. A run that fails is recorded
 * as failed and leaves the window of the last successful run in place; it is returned, not thrown. Once the run is recorded, its candidates
 * are recorded with the fate each reached, a failed run's included (issue I-11), and the outlets the runs keep are found from them (task 8.5).
 * The fixed items of the topics are filled first (task 8.6), the ones filled from a search through the run's sources, each one more search of
 * the run's budget (task 8.7), and recorded on the run for its post; the subject of each filled one excludes the news items that tell the
 * same, and the article a filled one links is not taken again. When no model is available for the selection or the deduplication, the stage
 * is tried again later with the candidates already found, inside the run's slot (I-35), and the run fails only when those tries are spent.
 */
export class RunSearch {
  constructor(private readonly deps: RunSearchDependencies) {}

  /** Runs a search started by `trigger`; a manual run is the same as a scheduled one, its window included. */
  async run(trigger: RunTrigger): Promise<FinishedSearchRun> {
    const { clock, ids, runs, criteria, lookBackHours } = this.deps
    const startedAt = clock.now()
    const window = nextTimeWindow(await runs.lastSuccessful(), startedAt, lookBackHours)
    const started = startSearchRun(ids.next(), window, startedAt, trigger)
    const counts = { found: 0, taken: 0 }
    const fates = new CandidateFates()
    let fixed: FixedItemsOfRun = NO_FIXED_ITEMS
    let sources: RunSources | undefined
    let finished: FinishedSearchRun
    try {
      const runSources = await this.deps.sources.forRun(
        searchQueriesOf(criteria.include).length + (this.deps.fixedItems?.searchesOn(startedAt) ?? 0)
      )
      sources = runSources
      fixed = (await this.deps.fixedItems?.fill(startedAt, runSources)) ?? NO_FIXED_ITEMS
      const laterTries = new ModelLaterTries(
        this.deps.modelLaterTries ?? NO_LATER_TRIES,
        clock,
        this.deps.log ?? NO_LOG,
        started.id,
        startedAt
      )
      const taken = await this.search(
        runSources,
        laterTries,
        started.id,
        window,
        counts,
        fates,
        withFixedItemSubjects(criteria, fixed.filled),
        new Set(fixed.filled.map((item) => normalizeLink(item.link)))
      )
      finished = succeedSearchRun(started, { found: counts.found, taken }, clock.now(), sources.failures(), fixed)
    } catch (error) {
      finished = failSearchRun(started, describe(error), { ...counts }, clock.now(), sources?.failures(), fixed)
    }
    await runs.save(finished)
    await this.deps.recordCandidates?.record(finished.id, fates.records(finished.id, clock.now()))
    await this.deps.findOutlets?.update(finished.id)
    return finished
  }

  private async search(
    sources: RunSources,
    laterTries: ModelLaterTries,
    runId: string,
    window: TimeWindow,
    counts: { found: number },
    fates: CandidateFates,
    selectionCriteria: SearchCriteria,
    fixedLinks: ReadonlySet<string>
  ): Promise<number> {
    const { criteria, dropKnownLinks, selectNews, deduplicateEvents, items, ids } = this.deps
    const found: NewsCandidate[] = []
    for (const { placement, query, terms } of searchQueriesOf(criteria.include)) {
      // The article a fixed item shows (task 8.7) is not taken again as a news item
      const ofQuery = (await sources.search(query, window, terms)).filter(
        (candidate) => !fixedLinks.has(normalizeLink(candidate.link))
      )
      fates.found(placement, ofQuery)
      found.push(...ofQuery)
    }
    counts.found = found.length
    const unknown = await dropKnownLinks.drop(found)
    fates.linksMatched(unknown)
    const selection = await laterTries.run(ModelStage.Selection, () => selectNews.select(unknown, selectionCriteria))
    fates.selected(selection)
    const stories = await laterTries.run(ModelStage.Deduplication, () =>
      deduplicateEvents.deduplicate(selection.kept, window)
    )
    fates.deduplicated(selection.kept, stories)
    const taking = stories.map((story) => ({
      story,
      item: takeNewsItem({
        id: ids.next(),
        runId,
        ...story.candidate,
        placement: story.placement,
        importance: story.importance
      })
    }))
    const stored = new Set(await items.addNew(taking.map(({ item }) => item)))
    for (const { story, item } of taking) {
      fates.stored(story, stored.has(item))
    }
    return stored.size
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
