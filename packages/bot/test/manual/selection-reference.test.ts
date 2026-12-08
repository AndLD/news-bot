import { SelectNews, type Selection } from '../../src/application/selection/select-news'
import type { NewsCandidate } from '../../src/domain/news-candidate'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { ownerCriteria } from '../support/labelled-candidates'

// The excluding group of reference and advertising articles against the real model (I-23): the five titles the acceptance run's post listed are
// dropped, and the news named here beforehand stay. Run with `npm run test:manual -w packages/bot -- selection-reference`.
const apiKey = process.env.GEMINI_API_KEY ?? ''
const model = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'
const GROUP = 'Довідкове та рекламне'

const EXCLUDED = [
  'Формула-1 у 2026 році: результати гран-прі та турнірна таблиця пілотів',
  'Прем’єр-ліга України: розклад і результати матчів 15-го туру',
  'Жеребкування відбору на Євро-2028: де дивитися онлайн',
  'Зарядні станції для квартири у 2026 році – рейтинг найкращих моделей',
  'Не тільки при ТЦК: які п’ять видів ВЛК працюють в Україні'
]
const KEPT = [
  'Збірна України обіграла Албанію 2:0 у відборі на Євро-2028',
  'Шахтар переміг Слован у матчі Ліги чемпіонів',
  'НБУ підвищив облікову ставку до 16%',
  'Уряд змінив порядок бронювання працівників з 1 січня',
  'Рада ухвалила закон про підвищення мінімальної пенсії',
  'ТЦК почали надсилати повістки через Резерв+ за новими правилами'
]

const candidates: NewsCandidate[] = [...EXCLUDED, ...KEPT].map((title, index) => ({
  title,
  link: `https://example.com/news/${String(index)}`,
  source: 'example.com',
  summary: title,
  publishedAt: new Date('2026-12-06T15:00:00Z'),
  foundBy: ['tavily']
}))

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`reference and advertising articles against ${model}`, () => {
  let selection: Selection

  beforeAll(async () => {
    selection = await new SelectNews(new GeminiLanguageModel({ apiKey, apiUrl, model }), console).select(
      candidates,
      ownerCriteria()
    )
  })

  /** What the selection made of a title: its excluding group, `kept` or `out of scope`. */
  const verdictOf = (title: string): string =>
    selection.excluded.find(({ candidate }) => candidate.title === title)?.group ??
    (selection.kept.some(({ candidate }) => candidate.title === title) ? 'kept' : 'out of scope')

  // An item of no Ukrainian subject may be judged out of scope instead, which keeps it out of the post as well
  it.each(EXCLUDED)('drops: %s', (title) => {
    expect([GROUP, 'out of scope']).toContain(verdictOf(title))
  })

  it.each(KEPT)('keeps: %s', (title) => {
    expect(verdictOf(title)).toBe('kept')
  })
})
