import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { z } from 'zod'

import type { NewsCandidate } from '../../src/domain/news-candidate'
import type { SearchCriteria } from '../../src/domain/search-criteria'
import { SelectionVerdict } from '../../src/domain/selection-verdict'
import { searchCriteriaSchema } from '../../src/infrastructure/owner-files/owner-file-schemas'
import { readFixture } from './stubs/replay-stub'

const labelSchema = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal(SelectionVerdict.Keep), topicId: z.string(), partId: z.string().optional() }),
  z.object({ verdict: z.literal(SelectionVerdict.Excluded), group: z.string() }),
  z.object({ verdict: z.literal(SelectionVerdict.OutOfScope) })
])

const fixtureSchema = z.object({
  candidates: z.array(
    z.object({
      label: labelSchema,
      title: z.string(),
      link: z.string(),
      source: z.string(),
      summary: z.string(),
      publishedAt: z.iso.datetime().transform((text) => new Date(text))
    })
  )
})

/** The verdict a reader expects for a candidate of the labelled fixture. */
export type SelectionLabel = z.infer<typeof labelSchema>

export interface LabelledCandidate {
  readonly label: SelectionLabel
  readonly candidate: NewsCandidate
}

/** The candidates of the labelled fixture of the selection (task 3.4), each with its expected verdict. */
export function labelledCandidates(): readonly LabelledCandidate[] {
  return fixtureSchema
    .parse(readFixture('selection/labelled-candidates.json'))
    .candidates.map(({ label, ...candidate }) => ({ label, candidate: { ...candidate, foundBy: ['tavily'] } }))
}

/** The answer a model that agrees with every label gives, with the importance `importance` for each kept candidate. */
export function labelledAnswer(labelled: readonly LabelledCandidate[], importance = 4): unknown {
  return {
    items: labelled.map(({ label }, index) => ({
      ref: `c${String(index + 1)}`,
      verdict: label.verdict,
      topicId: label.verdict === SelectionVerdict.Keep ? label.topicId : null,
      partId: label.verdict === SelectionVerdict.Keep ? (label.partId ?? null) : null,
      importance: label.verdict === SelectionVerdict.Keep ? importance : null,
      excludedGroup: label.verdict === SelectionVerdict.Excluded ? label.group : null
    }))
  }
}

/** The search criteria of the owner's file, which the labels follow. */
export function ownerCriteria(): SearchCriteria {
  return searchCriteriaSchema.parse(
    JSON.parse(readFileSync(join(__dirname, '..', '..', 'config', 'search-criteria.json'), 'utf8'))
  )
}
