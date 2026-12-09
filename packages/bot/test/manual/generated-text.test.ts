import { resolve } from 'node:path'

import { CheckPostLanguage } from '../../src/application/language/check-post-language'
import { WriteGeneratedText } from '../../src/application/writing/write-generated-text'
import { LanguageVerdict } from '../../src/domain/language-verdict'
import { composePost } from '../../src/domain/post'
import { GeminiLanguageModel } from '../../src/infrastructure/gemini/gemini-language-model'
import { loadOwnerFiles, readTextFrom } from '../../src/infrastructure/owner-files/load-owner-files'
import { aNewsItem } from '../support/builders/news-item'
import { validEnvironment } from '../support/valid-environment'

// The generated text of the footer by the real model and the shipped prompt (task 6.14): run by hand with
// `npm run test:manual -w packages/bot -- generated-text` and a GEMINI_API_KEY in the environment (the script loads it from .env.manual at the
// root); without the key the suite is skipped. Five requests at most: three texts in a row, each given the ones before it, and the language
// check of the last. The texts are printed for the reader to judge.
const apiKey = process.env.GEMINI_API_KEY ?? ''
const model = process.env.GEMINI_MODEL ?? 'gemini-flash-lite-latest'
const apiUrl = process.env.GEMINI_API_URL ?? 'https://generativelanguage.googleapis.com'

const { template, languageRules } = loadOwnerFiles(
  {
    searchCriteria: validEnvironment['SEARCH_CRITERIA_FILE'] ?? '',
    topics: validEnvironment['TOPICS_FILE'] ?? '',
    postTemplate: validEnvironment['POST_TEMPLATE_FILE'] ?? '',
    languageRules: validEnvironment['LANGUAGE_RULES_FILE'] ?? '',
    sources: validEnvironment['SOURCES_FILE'] ?? ''
  },
  readTextFrom(resolve(__dirname, '../..'))
)
const DAY_MS = 24 * 60 * 60 * 1000

// A run without the key skips the suite instead of failing
const describeWithKey = apiKey === '' ? describe.skip : describe

describeWithKey(`the generated text of the footer by ${model}`, () => {
  it('is a new, short text of kind words for each of three posts in a row, and the last passes the language check', async () => {
    const language = new GeminiLanguageModel({ apiKey, apiUrl, model })
    const earlier: string[] = []
    const writer = new WriteGeneratedText(language, { lastGeneratedTexts: () => Promise.resolve([...earlier]) })
    const start = Date.now()
    for (let day = 0; day < 3; day++) {
      const written = await writer.write(template, new Date(start + day * DAY_MS))
      process.stdout.write(`${JSON.stringify(written)}\n`)
      expect(written).toHaveProperty('text')
      earlier.unshift(written !== undefined && 'text' in written ? written.text : '')
    }
    expect(new Set(earlier).size).toBe(3)
    expect(earlier.join(' ')).not.toMatch(/#|\p{Extended_Pictographic}/u)

    const item = aNewsItem({ id: 'rate', title: 'НБУ зберіг облікову ставку' })
    const post = composePost({
      id: 'manual',
      runId: 'manual',
      listedItemIds: [item.id],
      skippedItemIds: [],
      composedAt: new Date(start)
    })
    const posts = {
      add: () => Promise.reject(new Error('not used')),
      save: () => Promise.resolve(),
      findById: () => Promise.reject(new Error('not used')),
      lastGeneratedTexts: () => Promise.reject(new Error('not used')),
      publishedBefore: () => Promise.reject(new Error('not used'))
    }
    const checked = await new CheckPostLanguage(language, posts, { now: () => new Date() }, languageRules, {
      info: () => undefined,
      warn: () => undefined
    }).check(post, [item], template, { generatedText: earlier[0] })
    process.stdout.write(`${JSON.stringify(checked)}\n`)
    expect(checked).toMatchObject({ verdict: LanguageVerdict.Passed, generatedText: expect.any(String) as string })
  })
})
