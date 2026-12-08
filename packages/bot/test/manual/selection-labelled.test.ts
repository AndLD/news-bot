import { SelectNews, type Selection } from '../../src/application/selection/select-news'
import { SelectionVerdict } from '../../src/domain/selection-verdict'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { labelledCandidates, ownerCriteria, type SelectionLabel } from '../support/labelled-candidates'

// The labelled fixture of the selection against the real model (task 3.4): run by hand with `npm run test:manual -w packages/bot` and a
// GEMINI_API_KEY in the environment (the script loads it from .env.manual at the root); without the key the suite is skipped; GEMINI_MODEL picks the model to compare (Flash-Lite by default, as in the configuration).
const apiKey = process.env.GEMINI_API_KEY ?? ''
const model = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'
const labelled = labelledCandidates()

/** The verdict the selection gave a candidate, in the shape of a label. */
function verdictOf(selection: Selection, link: string): SelectionLabel | undefined {
  const kept = selection.kept.find(({ candidate }) => candidate.link === link)
  if (kept !== undefined) {
    const { topicId, partId } = kept.placement
    return partId === undefined
      ? { verdict: SelectionVerdict.Keep, topicId }
      : { verdict: SelectionVerdict.Keep, topicId, partId }
  }
  const excluded = selection.excluded.find(({ candidate }) => candidate.link === link)
  if (excluded !== undefined) {
    return { verdict: SelectionVerdict.Excluded, group: excluded.group }
  }
  return selection.outOfScope.some((candidate) => candidate.link === link)
    ? { verdict: SelectionVerdict.OutOfScope }
    : undefined
}

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`the labelled candidates against ${model}`, () => {
  let selection: Selection

  beforeAll(async () => {
    selection = await new SelectNews(new GeminiLanguageModel({ apiKey, apiUrl, model }), console).select(
      labelled.map(({ candidate }) => candidate),
      ownerCriteria()
    )
  })

  it.each(labelled.map(({ label, candidate }) => [candidate.title, label, candidate.link] as const))(
    '%s',
    (_title, label, link) => {
      expect(verdictOf(selection, link)).toEqual(label)
    }
  )
})
