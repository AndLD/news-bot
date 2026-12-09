import type { Collection, Db } from 'mongodb'

import type { SearchRunRepository } from '../../application/ports/search-run-repository'
import { RunOutcome } from '../../domain/run-outcome'
import { RunTrigger } from '../../domain/run-trigger'
import type { SearchRun, SucceededSearchRun } from '../../domain/search-run'
import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

/** The search runs in MongoDB: one document per run, the run's own fields, with a unique `id`. */
export class MongoSearchRunRepository implements SearchRunRepository {
  private readonly runs: Collection<SearchRun>

  constructor(
    db: Db,
    private readonly clean: CleanSecrets = secretCleaner()
  ) {
    this.runs = db.collection<SearchRun>(CollectionName.SearchRuns)
  }

  /** Creates the indexes the queries need; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the search runs', () =>
      this.runs.createIndexes([
        { key: { id: 1 }, name: 'unique_id', unique: true },
        { key: { outcome: 1, 'timeWindow.to': -1 }, name: 'last_successful' }
      ])
    )
  }

  /** The errors a run holds are stored cleaned of secrets (I-25). */
  async save(run: SearchRun): Promise<void> {
    await storeCall(`save the search run ${run.id}`, () =>
      this.runs.replaceOne({ id: run.id }, withCleanErrors(run, this.clean), { ...WRITE_OPTIONS, upsert: true })
    )
  }

  async findById(id: string): Promise<SearchRun | undefined> {
    const run = await storeCall(`read the search run ${id}`, () =>
      this.runs.findOne({ id }, { projection: DOMAIN_PROJECTION })
    )
    return run ?? undefined
  }

  /** The index of `startedAt` is the statistics reader's (`started_at`). */
  async latest(): Promise<SearchRun | undefined> {
    const run = await storeCall('read the latest search run', () =>
      this.runs.findOne({}, { sort: { startedAt: -1, _id: -1 }, projection: DOMAIN_PROJECTION })
    )
    return run ?? undefined
  }

  async lastSuccessful(): Promise<SucceededSearchRun | undefined> {
    const run = await storeCall('read the last successful search run', () =>
      this.runs.findOne<SucceededSearchRun>(
        { outcome: RunOutcome.Succeeded },
        { sort: { 'timeWindow.to': -1 }, projection: DOMAIN_PROJECTION }
      )
    )
    return run ?? undefined
  }

  /** Reads by the statistics reader's index of `startedAt` (`started_at`). */
  async failedScheduledInARow(before: Date): Promise<number> {
    return storeCall('count the failed scheduled search runs', async () => {
      const success = await this.runs.findOne<SucceededSearchRun>(
        { outcome: RunOutcome.Succeeded, startedAt: { $lt: before } },
        { sort: { startedAt: -1 }, projection: DOMAIN_PROJECTION }
      )
      return this.runs.countDocuments({
        outcome: RunOutcome.Failed,
        trigger: { $ne: RunTrigger.Manual },
        startedAt: { $lt: before, ...(success !== null && { $gt: success.startedAt }) }
      })
    })
  }
}

function withCleanErrors(run: SearchRun, clean: CleanSecrets): SearchRun {
  if (run.outcome === undefined) {
    return run
  }
  const cleanReasons = <T extends { readonly reason: string }>(failures: readonly T[]): T[] =>
    failures.map((failure) => ({ ...failure, reason: clean(failure.reason) }))
  return {
    ...run,
    ...(run.outcome === RunOutcome.Failed && { error: clean(run.error) }),
    ...(run.failedSources && { failedSources: cleanReasons(run.failedSources) }),
    ...(run.failedFixedItems && { failedFixedItems: cleanReasons(run.failedFixedItems) })
  }
}
