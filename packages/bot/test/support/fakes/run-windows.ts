import type { SearchRunRepository } from '../../../src/application/ports/search-run-repository'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { startSearchRun } from '../../../src/domain/search-run'
import { createTimeWindow } from '../../../src/domain/time-window'

const HOUR = 3_600_000

/** The runs of a post, for a test that does not care which: every run is stored, its window from `from`. */
export function runsFrom(from: Date): Pick<SearchRunRepository, 'findById'> {
  const to = new Date(from.getTime() + HOUR)
  return {
    findById: (id) => Promise.resolve(startSearchRun(id, createTimeWindow(from, to), to, RunTrigger.Scheduled))
  }
}
