import { randomUUID } from 'node:crypto'

import { DeduplicateEvents } from '../../src/application/deduplication/deduplicate-events'
import { languageCheckAnswerSchema, readLanguageCheck } from '../../src/application/language/language-check-answer'
import {
  languageCheckInput,
  languageCheckInstruction,
  writingInput,
  writingInstruction
} from '../../src/application/prompts'
import type { LanguageModel } from '../../src/application/ports/language-model'
import { SelectNews } from '../../src/application/selection/select-news'
import { WRITING_PART_SIZE } from '../../src/application/writing/write-post'
import { readWriting, SUMMARY_LENGTH, writingAnswerSchema } from '../../src/application/writing/writing-answer'
import { HIGHLIGHT_LIMIT } from '../../src/domain/post-writing'
import type { SelectedCandidate } from '../../src/domain/selected-candidate'
import { createTimeWindow } from '../../src/domain/time-window'
import { DEFAULT_GEMINI_MODEL } from '../../src/infrastructure/config/load-config'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { FALLBACK_REQUEST_TIMEOUT_MS } from '../../src/infrastructure/gemini/language-model-with-fallback'
import { aNewsItem } from '../support/builders/news-item'
import { aSelected } from '../support/builders/selected-candidate'
import { ownerCriteria } from '../support/labelled-candidates'

// The largest requests of a run against the real model, with made-up news (I-14): Gemini refuses a request whose answer schema is too large.
// Run by hand with `npm run test:manual -w packages/bot -- large-requests`; without GEMINI_API_KEY the suite is skipped.
const apiKey = process.env.GEMINI_API_KEY ?? ''
// GEMINI_MODEL names another model to try as the second one, GEMINI_FALLBACK_MODEL, with its longer timeout (I-15)
const modelName = process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL
const asSecondModel = modelName !== DEFAULT_GEMINI_MODEL
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'
const describeWithKey = apiKey === '' ? describe.skip : describe

// A request may take its five tries of at most 60 s each (180 s as the second model), and the 75 s between them
jest.setTimeout(asSecondModel ? 1_000_000 : 400_000)

const window = createTimeWindow(new Date('2026-12-01T05:00:00Z'), new Date('2026-12-01T14:00:00Z'))
const CITIES = [
  ...[
    'Києві',
    'Львові',
    'Одесі',
    'Дніпрі',
    'Харкові',
    'Полтаві',
    'Луцьку',
    'Сумах',
    'Рівному',
    'Чернігові',
    'Вінниці',
    'Житомирі'
  ],
  ...[
    'Ужгороді',
    'Чернівцях',
    'Тернополі',
    'Хмельницькому',
    'Черкасах',
    'Кропивницькому',
    'Миколаєві',
    'Запоріжжі',
    'Умані',
    'Бродах'
  ],
  ...[
    'Ковелі',
    'Калуші',
    'Стрию',
    'Дрогобичі',
    'Мукачеві',
    'Білій Церкві',
    'Броварах',
    'Ірпені',
    'Бучі',
    'Фастові',
    'Ніжині',
    'Лубнах',
    'Коломиї'
  ]
]
const HAPPENINGS = [
  'відкрили нову школу',
  'подорожчав проїзд в автобусах',
  'запустили новий маршрут тролейбуса',
  'завершили ремонт мосту',
  'відкрили центр для переселенців',
  'запровадили електронну чергу до лікарів',
  'почали виплати ветеранам',
  'обрали нового ректора університету',
  'побудували сонячну електростанцію',
  'відкрили музей вишиванки',
  'оголосили конкурс на забудову ринку',
  'закрили на ремонт басейн',
  'висадили тисячу дерев у парку',
  'створили раду підприємців',
  'купили десять карет швидкої допомоги',
  'провели марафон на підтримку бібліотек',
  'знизили податок для пекарень',
  'знайшли давнє городище під час розкопок',
  'відкрили притулок для тварин',
  'перейменували центральну площу'
]

/** The made-up headline number `index`: a city and a happening, each pair once in `CITIES.length * HAPPENINGS.length` headlines. */
const headline = (index: number): string =>
  `У ${CITIES[index % CITIES.length] ?? ''} ${HAPPENINGS[Math.floor(index / CITIES.length)] ?? ''}`
const summary = (index: number): string => `${headline(index)}. Про це повідомила міська рада. `.repeat(3)

/** Made-up news: `count` candidates, from the headline `first` on. */
const candidates = (count: number, first = 0): SelectedCandidate[] =>
  Array.from({ length: count }, (_none, index) =>
    aSelected(`new-${String(index)}`, 3, { title: headline(first + index), summary: summary(first + index) })
  )

const listed = candidates(400).map(({ candidate }, index) => ({ id: `item-${String(index)}`, title: candidate.title }))

/** The messages of an error and of its causes, the outermost first. */
function causesOf(error: unknown): string[] {
  return error instanceof Error ? [error.message, ...causesOf(error.cause)] : []
}

describeWithKey(`the largest requests against ${modelName}`, () => {
  const gemini = new GeminiLanguageModel({
    apiKey,
    apiUrl,
    model: modelName,
    ...(asSecondModel ? { requestTimeoutMs: FALLBACK_REQUEST_TIMEOUT_MS } : {})
  })
  // The reason of a failure is in its causes, which Jest does not print
  const model: LanguageModel = {
    generateStructured: (request) =>
      gemini.generateStructured(request).catch((error: unknown) => {
        throw new Error(causesOf(error).join(' <- ').slice(0, 2000))
      })
  }

  /** Prints what an answer needed to be read (I-29). */
  const log = { warn: (fields: object) => void process.stdout.write(`${JSON.stringify(fields)}\n`) }

  it.each([
    { stored: 216, fresh: 50 },
    { stored: 229, fresh: 112 },
    { stored: 500, fresh: 200 }
  ])('groups $fresh new items against $stored stored ones', async ({ stored, fresh }) => {
    const items = Array.from({ length: stored }, (_none, index) =>
      aNewsItem({ id: randomUUID(), title: headline(index), summary: summary(index) })
    )
    const store = { publishedSince: () => Promise.resolve(items) }

    // The first new item repeats the last stored one; the others are new
    const stories = await new DeduplicateEvents(model, store, log).deduplicate(candidates(fresh, stored - 1), window)

    const taken = stories.map(({ candidate }) => candidate.title)
    expect(taken).not.toContain(headline(stored - 1))
    // The others are events of their own: a model that calls them stored, or groups them, would lose news
    expect(taken.length).toBeGreaterThanOrEqual((fresh - 1) * 0.9)
  })

  it('selects among 400 candidates', async () => {
    const found = candidates(400).map(({ candidate }) => candidate)

    const { kept, excluded, outOfScope, unjudged } = await new SelectNews(model, log).select(found, ownerCriteria())

    expect(kept.length + excluded.length + outOfScope.length + unjudged.length).toBe(found.length)
  })

  it('checks the language of 400 texts', async () => {
    const texts = new Map(listed.map((item, index) => [`t${String(index + 1)}`, item.title]))

    const answer = await model.generateStructured({
      instruction: languageCheckInstruction({ nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: [] }),
      input: languageCheckInput(texts),
      answer: languageCheckAnswerSchema(texts, () => false)
    })

    expect(readLanguageCheck(answer, texts, () => false).checked).toHaveLength(texts.size)
  })

  it('writes the first part of a post of 400 items, the other titles with it for the summary (I-17)', async () => {
    const titles = new Map(listed.slice(0, WRITING_PART_SIZE).map((item, index) => [`i${String(index + 1)}`, item]))
    const otherItems = listed.slice(WRITING_PART_SIZE).map(({ title }) => ({ topic: 'Міста', title }))

    const answer = await model.generateStructured({
      instruction: writingInstruction(HIGHLIGHT_LIMIT, SUMMARY_LENGTH),
      input: writingInput(new Map([...titles].map(([ref, { title }]) => [ref, { topic: 'Міста', title }])), {
        otherItems
      }),
      answer: writingAnswerSchema()
    })

    expect(readWriting(answer, titles, true).items.size).toBeGreaterThanOrEqual(titles.size * 0.9)
  })
})
