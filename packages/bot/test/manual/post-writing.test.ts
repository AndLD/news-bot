import { CheckPostLanguage } from '../../src/application/language/check-post-language'
import type { PostRepository } from '../../src/application/ports/post-repository'
import { WritePost } from '../../src/application/writing/write-post'
import { composeDigest } from '../../src/domain/digest'
import { LanguageVerdict } from '../../src/domain/language-verdict'
import { composePost } from '../../src/domain/post'
import type { PostTemplate } from '../../src/domain/post-template'
import type { PostWriting } from '../../src/domain/post-writing'
import { renderPost } from '../../src/domain/render-post'
import { splitPost } from '../../src/domain/split-post'
import type { Topic } from '../../src/domain/topic'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { aNewsItem } from '../support/builders/news-item'

// The writing of a post by the real model (task 6.11): run by hand with `npm run test:manual -w packages/bot` and a GEMINI_API_KEY in the
// environment (the script loads it from .env.manual at the root); without the key the suite is skipped. Three requests at most: the writing,
// and the language check of its summary with the titles. The rendered post is printed for the reader to judge.
const apiKey = process.env.GEMINI_API_KEY ?? ''
const model = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка, фінанси та світ', icon: '💰', parts: [] },
  { id: 'mobilisation', name: 'Мобілізація та військовий облік', icon: '🪖', parts: [] },
  { id: 'services', name: 'Держпослуги та закони', icon: '⚖️', parts: [] },
  { id: 'transport', name: 'Інфраструктура та транспорт', icon: '🚆', parts: [] }
]
const template: PostTemplate = {
  header: { text: '🇺🇦 Головне за {date}', style: 'bold', upperCase: true },
  summary: { text: '⚠️ Коротко:', style: 'bold' },
  topic: { text: '{icon} {name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source', emoji: '▪️' }
}
// Titles in the manner of the owner's draft; none is about attacks, the dead or outages, which the search criteria leave out
const items = [
  ['economy', 'НБУ: долар — 45,21 грн, євро — 49,11 грн'],
  ['economy', 'Сенатор пропонує Кремлю ультиматум: два тижні або $285 млрд Україні'],
  ['mobilisation', 'Роботодавцям: зміни облікових даних подати до ТЦК до 4 грудня'],
  ['mobilisation', 'З 9 грудня в «Резерв+» — нова відмітка для тих, хто має відстрочку'],
  ['services', 'Частині пенсіонерів — пройти ідентифікацію до 31 грудня'],
  ['transport', 'З 3 грудня скасовано поїзд №86/85 Львів — Дніпро']
].map(([topicId, title], index) =>
  aNewsItem({
    id: `item-${String(index + 1)}`,
    title,
    source: 'Джерело',
    link: `https://example.com/${String(index + 1)}`,
    importance: 5 - Math.floor(index / 2),
    placement: { topicId: topicId ?? '' }
  })
)
const excluded = /атак|обстріл|загибл|жалоб|знеструм|відключ/iu

const posts: PostRepository = {
  add: () => Promise.reject(new Error('not used')),
  save: () => Promise.resolve(),
  findById: () => Promise.reject(new Error('not used')),
  publishedBefore: () => Promise.reject(new Error('not used'))
}

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`the writing of a post by ${model}`, () => {
  const digest = composeDigest(items, topics, 30)
  const language = new GeminiLanguageModel({ apiKey, apiUrl, model })
  let writing: PostWriting

  beforeAll(async () => {
    if (digest === undefined) {
      throw new Error('the fixture makes a digest')
    }
    writing = await new WritePost(language).write(digest, template)
  })

  it('gives most items an emoji, and highlights only what their titles hold', () => {
    const written = [...writing.items.values()]
    expect(written.filter((item) => item.emoji !== undefined).length).toBeGreaterThanOrEqual(items.length - 1)
    for (const item of items) {
      for (const highlight of writing.items.get(item.id)?.highlights ?? []) {
        expect(item.title).toContain(highlight.text)
      }
    }
  })

  it('writes a short summary from the titles alone, which passes the language check', async () => {
    expect(writing.summary).toBeDefined()
    const summary = writing.summary?.text ?? ''
    expect(summary.length).toBeGreaterThan(20)
    expect(summary).not.toMatch(excluded)

    const post = composePost({
      id: 'manual',
      runId: 'manual',
      listedItemIds: items.map((item) => item.id),
      skippedItemIds: [],
      composedAt: new Date()
    })
    const rules = { nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: [] }
    const checked = await new CheckPostLanguage(language, posts, { now: () => new Date() }, rules, {
      info: () => undefined
    }).check(post, digest?.listed ?? [], template, summary)
    expect(checked.verdict).toBe(LanguageVerdict.Passed)

    // For the reader: the post as Telegram would receive it
    const rendered = renderPost(
      digest ?? { sections: [], listed: [], skipped: [] },
      template,
      { at: new Date(), from: new Date() },
      writing
    )
    process.stdout.write(`${splitPost(rendered.blocks).join('\n\n---\n\n')}\n`)
  })
})
