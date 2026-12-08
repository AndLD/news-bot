import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import { LanguageVerdict } from '../../../../src/domain/language-verdict'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { PostState } from '../../../../src/domain/post-state'
import { GeminiLanguageModel } from '../../../../src/infrastructure/gemini/gemini-language-model'
import { MongoPostRepository } from '../../../../src/infrastructure/mongodb/mongo-post-repository'
import type { LanguageRules } from '../../../../src/domain/language-rules'
import { aNewsItem } from '../../../support/builders/news-item'
import { createGeminiStub, GeminiRoute } from '../../../support/stubs/replay-stub'
import { useTestDatabase } from '../../support/test-database'

const now = new Date('2026-12-02T07:05:00Z')
const template: PostTemplate = {
  header: { text: 'Новини за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title} ({source})', style: 'plain', linked: 'title' }
}
const russian = aNewsItem({ id: 'ru', title: 'Объявлена эвакуация' })

const rules: LanguageRules = { nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: [] }

describe('CheckPostLanguage through the Gemini adapter and MongoDB', () => {
  const db = useTestDatabase()
  const stub = createGeminiStub()
  let posts: MongoPostRepository
  let check: CheckPostLanguage

  beforeAll(async () => {
    await stub.start()
    posts = new MongoPostRepository(db(), Math.random)
    await posts.ensureIndexes()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    const model = new GeminiLanguageModel({
      apiKey: 'gemini-test-key',
      apiUrl: stub.url,
      model: 'gemini-flash-lite-latest'
    })
    check = new CheckPostLanguage(model, posts, { now: () => now }, rules, {
      info: () => undefined,
      warn: () => undefined
    })
  })

  async function composed(): Promise<Awaited<ReturnType<MongoPostRepository['add']>>> {
    return posts.add({
      runId: 'run-1',
      listedItemIds: ['ru'],
      skippedItemIds: [],
      composedAt: new Date('2026-12-02T07:04:00Z')
    })
  }

  it('passes a post after its one correction, with two requests whose input, not the schema, names the texts', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-problem.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-ok.json' })
    const post = await composed()

    const result = await check.check(post, [russian], template)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [{ ...russian, title: 'Оголошено евакуацію' }],
      leftOut: []
    })
    const requests = stub.requestsOf(GeminiRoute.GenerateContent)
    expect(requests).toHaveLength(2)
    const body = requests[0]?.body as { contents: unknown; generationConfig: unknown }
    expect(JSON.stringify(body.contents)).toContain('\\"ref\\":\\"t1\\"')
    expect(JSON.stringify(body.generationConfig)).not.toContain('"t1"')
    expect(await posts.findById(post.id)).toEqual(post)
  })

  it('passes a post whose second check still remarks on a word, and stores nothing', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-problem.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-still-wrong.json' })
    const post = await composed()

    const result = await check.check(post, [russian], template)

    expect(result).toMatchObject({ verdict: LanguageVerdict.Passed, leftOut: [] })
    expect(await posts.findById(post.id)).toEqual(post)
  })

  it('stores a post with no item left in Ukrainian as rejected, with the reason', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-problem.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-language-check-foreign.json' })
    const post = await composed()

    await check.check(post, [russian], template)

    expect(await posts.findById(post.id)).toEqual({
      ...post,
      state: PostState.Rejected,
      rejectedAt: now,
      rejectionReason:
        'no news item of the post is in Ukrainian after the corrections; ' +
        'the title of item 1: letters Ukrainian does not use: ъ, э, речення російською; the title of item 1: не українською'
    })
  })
})
