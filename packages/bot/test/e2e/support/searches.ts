import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PACKAGE_ROOT } from './bot-process'

/** The searches of a run of the shipped criteria: one for each query of each placement (issue I-9), so each source gets this many requests. */
export const SEARCHES = (
  JSON.parse(readFileSync(join(PACKAGE_ROOT, 'config', 'search-criteria.json'), 'utf8')) as {
    include: { queries: unknown[] }[]
  }
).include.reduce((total, { queries }) => total + queries.length, 0)
