import { CheckPostLanguage } from '../../src/application/language/check-post-language'
import type { PostRepository } from '../../src/application/ports/post-repository'
import { LanguageVerdict } from '../../src/domain/language-verdict'
import { composePost } from '../../src/domain/post'
import type { PostTemplate } from '../../src/domain/post-template'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { aNewsItem } from '../support/builders/news-item'

// The language check of a post by the real model (I-16), with the titles that had post 6ZPARW rejected and what sites add to titles. Run by
// hand with `npm run test:manual -w packages/bot -- language-check`; without GEMINI_API_KEY the suite is skipped. Two requests at most. What
// the check corrected and what remained is printed for the reader to judge.
const apiKey = process.env.GEMINI_API_KEY ?? ''
const model = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'

const titles = [
  'Корецький: Кількість ухилянтів суттєво зростає, сотні тисяч будуть розброньовані',
  'ТЦК подав чоловіка в розшук без протоколу та постанови про штраф: суд зобов’язав прибрати дані з «Резерв+',
  '"Нуль ударів у площину". Полегенько назвав головну проблему Оболоні після поразки від Карпат',
  'У Дніпрі змінили маршрути трамваїв | Новини Дніпра | Дніпро Оперативний',
  'Пенсії проіндексують з березня. Читайте на UKR.NET',
  'НБУ зберіг облікову ставку',
  'Уряд ухвалив проєкт бюджету на наступний рік',
  'У Києві відкрили нову станцію метро',
  'Укрзалізниця додала поїзд Львів — Харків',
  'Студентам нагадали про строки подання на відстрочку',
  'Аптеки переходять на електронні рецепти',
  'Бізнес може подати заявку на грант до 31 грудня',
  'На кордоні з Польщею змінили режим роботи пункту пропуску',
  'Українська збірна перемогла на чемпіонаті Європи з плавання',
  'У Львові стартував книжковий ярмарок',
  'Верховна Рада підтримала закон про освіту',
  'МВФ погодив черговий транш для України',
  'Субсидії на опалювальний сезон призначать автоматично',
  'Харківська міськрада перейменувала кілька вулиць',
  'В Одесі подорожчає проїзд у тролейбусах',
  'Партнери оголосили новий пакет озброєння',
  'Дія запустила послугу реєстрації авто',
  'Лікарям первинної ланки підвищать зарплати',
  'Прем’єра українського фільму зібрала повні зали',
  'Дніпровський міст відкрили після ремонту',
  'Переселенцям продовжили виплати на проживання',
  'ІТ-компанії отримали податкові пільги в Дія.City',
  'Запас газу на зиму перевищив торішній',
  'Школу в прифронтовій громаді відбудували за кошти донорів',
  'Паспортні сервіси за кордоном запрацювали в нових містах'
]
const items = titles.map((title, index) => aNewsItem({ id: `item-${String(index + 1)}`, title }))
const template: PostTemplate = {
  header: { text: 'Новини', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{title} · {source}', style: 'plain' }
}
const posts: PostRepository = {
  add: () => Promise.reject(new Error('not used')),
  save: () => Promise.resolve(),
  findById: () => Promise.reject(new Error('not used')),
  lastGeneratedTexts: () => Promise.reject(new Error('not used')),
  publishedBefore: () => Promise.reject(new Error('not used'))
}

const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`the language check of a post by ${model}`, () => {
  it('keeps all 30 Ukrainian titles, closes the quotation and removes what a site added', async () => {
    const print = (fields: object): void => void process.stdout.write(`${JSON.stringify(fields, null, 1)}\n`)
    const log = { info: print, warn: print }
    const rules = { nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: [] }
    const check = new CheckPostLanguage(
      new GeminiLanguageModel({ apiKey, apiUrl, model }),
      posts,
      { now: () => new Date() },
      rules,
      log
    )
    const post = composePost({
      id: 'manual',
      runId: 'manual',
      listedItemIds: items.map((item) => item.id),
      skippedItemIds: [],
      composedAt: new Date()
    })

    const checked = await check.check(post, items, template)

    expect(checked).toMatchObject({ verdict: LanguageVerdict.Passed, leftOut: [] })
    const shown = checked.verdict === LanguageVerdict.Passed ? checked.items.map((item) => item.title) : []
    expect(shown).toHaveLength(30)
    expect(shown.join('\n')).not.toMatch(/Дніпро Оперативний|UKR\.NET/)
  })
})
