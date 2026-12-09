import type { OutletSettings } from '../../domain/news-source'
import { mergeKeptOutlets, type Outlet, OutletState, outletsToAdd } from '../../domain/outlet'
import type { CandidateRepository } from '../ports/candidate-repository'
import type { Clock } from '../ports/clock'
import type { OutletRepository } from '../ports/outlet-repository'
import type { OutletsNotice } from '../ports/outlets-notice'
import type { FindFeeds } from './find-feeds'

/** The part of the logger the finding of outlets writes to. */
export interface FindOutletsLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface FindOutletsDependencies {
  readonly candidates: Pick<CandidateRepository, 'keptHosts'>
  readonly outlets: Pick<OutletRepository, 'all' | 'add' | 'updateKept'>
  readonly feeds: Pick<FindFeeds, 'search'>
  readonly notice: OutletsNotice
  readonly clock: Clock
  readonly log: FindOutletsLog
  readonly settings: OutletSettings
  /** The domains no source ever uses: an outlet of one is never added. */
  readonly blocked: readonly string[]
}

/**
 * Finds the outlets of the news the runs keep (task 8.5), after each run: from the records of the candidates (I-11), with no search of its
 * own. The stored outlets get how often they were kept; an outlet kept in enough runs that is not stored yet is added, active, up to the cap,
 * with its feed when one is found and the id of the run (task 6.17); the administrators are told of those added. It only adds to the sources, so a failure is logged and never
 * fails the run.
 */
export class FindOutlets {
  constructor(private readonly deps: FindOutletsDependencies) {}

  async update(runId: string): Promise<void> {
    const { log } = this.deps
    let added: Outlet[]
    try {
      added = await this.addNew(runId)
    } catch (error) {
      log.warn({ err: error, runId }, 'the outlets of the runs could not be updated')
      return
    }
    if (added.length === 0) {
      return
    }
    log.info({ runId, outlets: added.map(({ domain }) => domain) }, 'outlets were added')
    try {
      await this.deps.notice.outletsAdded(added)
    } catch (error) {
      log.warn({ err: error, runId }, 'the notice of the outlets added could not be sent')
    }
  }

  private async addNew(runId: string): Promise<Outlet[]> {
    const { candidates, outlets, feeds, clock, settings, blocked } = this.deps
    const kept = mergeKeptOutlets(await candidates.keptHosts())
    const stored = await outlets.all()
    const known = new Set(stored.map(({ domain }) => domain))
    await outlets.updateKept(kept.filter(({ domain }) => known.has(domain)))
    const added: Outlet[] = []
    for (const { domain, runs, topics } of outletsToAdd(kept, stored, blocked, settings)) {
      const search = settings.findFeeds ? await feeds.search(domain) : undefined
      added.push({
        domain,
        state: OutletState.Active,
        topics,
        keptRuns: runs,
        ...search,
        addedByRun: runId,
        addedAt: clock.now()
      })
    }
    await outlets.add(added)
    return added
  }
}
