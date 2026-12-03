import { takeNewsItem } from '../../domain/news-item'
import type { NewsCandidate } from '../../domain/news-candidate'
import { nextTimeWindow } from '../../domain/next-time-window'
import type { SearchCriteria } from '../../domain/search-criteria'
import type { RunTrigger } from '../../domain/run-trigger'
import type { FinishedSearchRun } from '../../domain/search-run'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../domain/search-run'
import { MAX_PLACEMENTS_PER_RUN, searchQueryOf } from '../../domain/search-query'
import type { TimeWindow } from '../../domain/time-window'
import type { DeduplicateEvents } from '../deduplication/deduplicate-events'
import type { DropKnownLinks } from '../deduplication/drop-known-links'
import type { Clock } from '../ports/clock'
import type { IdGenerator } from '../ports/id-generator'
import type { NewsItemRepository } from '../ports/news-item-repository'
import type { NewsSearcher } from '../ports/news-searcher'
import type { SearchRunRepository } from '../ports/search-run-repository'
import type { SelectNews } from '../selection/select-news'

export interface RunSearchDependencies {
  readonly searcher: NewsSearcher
  readonly selectNews: Pick<SelectNews, 'select'>
  readonly dropKnownLinks: Pick<DropKnownLinks, 'drop'>
  readonly deduplicateEvents: Pick<DeduplicateEvents, 'deduplicate'>
  readonly items: Pick<NewsItemRepository, 'addNew'>
  readonly runs: SearchRunRepository
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly criteria: SearchCriteria
  readonly lookBackHours: number
}

/**
 * One search run (record 0001 gives the order): the window from the last successful run, a search for every placement, the links
 * already known dropped, the selection, the deduplication by event, the news items stored, the run recorded. A run that fails is recorded
 * as failed and leaves the window of the last successful run in place; it is returned, not thrown.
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
    let finished: FinishedSearchRun
    try {
      if (criteria.include.length > MAX_PLACEMENTS_PER_RUN) {
        throw new Error(
          `the search criteria have ${String(criteria.include.length)} placements, more than the ${String(MAX_PLACEMENTS_PER_RUN)} searches a run may make`
        )
      }
      const taken = await this.search(started.id, window, counts)
      finished = succeedSearchRun(started, { found: counts.found, taken }, clock.now())
    } catch (error) {
      finished = failSearchRun(started, describe(error), { ...counts }, clock.now())
    }
    await runs.save(finished)
    return finished
  }

  private async search(runId: string, window: TimeWindow, counts: { found: number }): Promise<number> {
    const { criteria, searcher, dropKnownLinks, selectNews, deduplicateEvents, items, ids } = this.deps
    const found: NewsCandidate[] = []
    for (const placement of criteria.include) {
      found.push(...(await searcher.search(searchQueryOf(placement.words), window)))
    }
    counts.found = found.length
    const unknown = await dropKnownLinks.drop(found)
    const { kept } = await selectNews.select(unknown, criteria)
    const stories = await deduplicateEvents.deduplicate(kept, window)
    const stored = await items.addNew(
      stories.map(({ candidate, placement, importance }) =>
        takeNewsItem({ id: ids.next(), runId, ...candidate, placement, importance })
      )
    )
    return stored.length
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
