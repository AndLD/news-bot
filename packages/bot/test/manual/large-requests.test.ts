import { randomUUID } from 'node:crypto'

import { DeduplicateEvents } from '../../src/application/deduplication/deduplicate-events'
import { SelectNews } from '../../src/application/selection/select-news'
import type { SelectedCandidate } from '../../src/domain/selected-candidate'
import { createTimeWindow } from '../../src/domain/time-window'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { aNewsItem } from '../support/builders/news-item'
import { aSelected } from '../support/builders/selected-candidate'
import { ownerCriteria } from '../support/labelled-candidates'

// The largest requests of a run against the real model, with made-up news (I-14): Gemini refuses a request whose answer schema is too large.
// Run by hand with `npm run test:manual -w packages/bot -- large-requests`; without GEMINI_API_KEY the suite is skipped.
const apiKey = process.env.GEMINI_API_KEY ?? ''
const modelName = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'
const describeWithKey = apiKey === '' ? describe.skip : describe

const window = createTimeWindow(new Date('2026-12-01T05:00:00Z'), new Date('2026-12-01T14:00:00Z'))
const CITIES = ['Києві', 'Львові', 'Одесі', 'Дніпрі', 'Харкові', 'Полтаві', 'Луцьку', 'Сумах', 'Рівному', 'Чернігові']
const HAPPENINGS = [
  'відкрили нову школу',
  'подорожчав проїзд у метро',
  'запустили новий маршрут тролейбуса',
  'відремонтували міст',
  'відкрили центр для переселенців',
  'змінили графік відключень світла',
  'почали виплати ветеранам'
]

/** A made-up headline; the numbers make each one an event of its own. */
const headline = (index: number): string =>
  `У ${CITIES[index % CITIES.length] ?? ''} ${HAPPENINGS[index % HAPPENINGS.length] ?? ''}: рішення №${String(index + 1)}`
const summary = (index: number): string => `${headline(index)}. Про це повідомила міська рада. `.repeat(3)

/** Made-up news: `count` candidates, from the headline `first` on. */
const candidates = (count: number, first = 0): SelectedCandidate[] =>
  Array.from({ length: count }, (_none, index) =>
    aSelected(`new-${String(index)}`, 3, { title: headline(first + index), summary: summary(first + index) })
  )

describeWithKey(`the largest requests against ${modelName}`, () => {
  const model = new GeminiLanguageModel({ apiKey, apiUrl, model: modelName })

  it.each([
    { stored: 216, fresh: 50 },
    { stored: 500, fresh: 200 }
  ])('groups $fresh new items against $stored stored ones', async ({ stored, fresh }) => {
    const items = Array.from({ length: stored }, (_none, index) =>
      aNewsItem({ id: randomUUID(), title: headline(index), summary: summary(index) })
    )
    const store = { publishedSince: () => Promise.resolve(items) }

    // The first new item repeats the last stored one; the others are new
    const stories = await new DeduplicateEvents(model, store).deduplicate(candidates(fresh, stored - 1), window)

    expect(stories.length).toBeGreaterThan(0)
    expect(stories.map(({ candidate }) => candidate.title)).not.toContain(headline(stored - 1))
  })

  it('selects among 400 candidates', async () => {
    const found = candidates(400).map(({ candidate }) => candidate)

    const { kept, excluded, outOfScope } = await new SelectNews(model).select(found, ownerCriteria())

    expect(kept.length + excluded.length + outOfScope.length).toBe(found.length)
  })
})
