import { CheckPostLanguage } from '../../../src/application/language/check-post-language'
import { PublishOutcome, PublishRunPost } from '../../../src/application/post/publish-run-post'
import { ResendPost } from '../../../src/application/post/resend-post'
import { WriteGeneratedText } from '../../../src/application/writing/write-generated-text'
import type { PostTemplate } from '../../../src/domain/post-template'
import { NO_WRITING } from '../../../src/domain/post-writing'
import type { Topic } from '../../../src/domain/topic'
import { GeminiLanguageModel } from '../../../src/infrastructure/gemini/gemini-language-model'
import { MongoNewsItemRepository } from '../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoPostRepository } from '../../../src/infrastructure/mongodb/mongo-post-repository'
import { TelegramPublisher } from '../../../src/infrastructure/telegram/telegram-publisher'
import { aNewsItem } from '../../support/builders/news-item'
import { aSource, sourcesOf } from '../../support/builders/source'
import { runsFrom } from '../../support/fakes/run-windows'
import { createGeminiStub, geminiAnswer, GeminiRoute } from '../../support/stubs/replay-stub'
import { TelegramMethod, TelegramStub } from '../../support/stubs/telegram-stub'
import { useTestDatabase } from '../support/test-database'

const topics: Topic[] = [{ id: 'economy', name: 'Економіка', parts: [] }]
const template: PostTemplate = {
  header: { text: 'Новини', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title}', style: 'plain' },
  footer: [{ text: '💬 {generated}', style: 'spoiler', prompt: 'Напиши добрі слова.', fallback: 'Бережіть себе' }]
}
const passes = (...refs: string[]): ReturnType<typeof geminiAnswer> =>
  geminiAnswer({ texts: refs.map((ref) => ({ ref, problems: [], corrected: null, ukrainian: true })) })

describe('the generated text of a post against the store and the stubs of Gemini and Telegram (task 6.14)', () => {
  const db = useTestDatabase()
  const telegram = new TelegramStub()
  const gemini = createGeminiStub()
  let now: Date
  let posts: MongoPostRepository
  let items: MongoNewsItemRepository
  let publishRunPost: PublishRunPost
  let resendPost: ResendPost

  beforeAll(async () => {
    await Promise.all([telegram.start(), gemini.start()])
    posts = new MongoPostRepository(db(), Math.random)
    await posts.ensureIndexes()
    items = new MongoNewsItemRepository(db())
    const clock = { now: () => now }
    const model = new GeminiLanguageModel({ apiKey: 'gemini-test-key', apiUrl: gemini.url, model: 'gemini-test' })
    publishRunPost = new PublishRunPost({
      items,
      posts,
      runs: runsFrom(new Date('2026-12-01T05:00:00Z')),
      writePost: { write: () => Promise.resolve(NO_WRITING) },
      writeGeneratedText: new WriteGeneratedText(model, posts),
      checkLanguage: new CheckPostLanguage(
        model,
        posts,
        clock,
        { nonUkrainianLetters: [], notes: [] },
        { info: () => undefined, warn: () => undefined }
      ),
      publisher: new TelegramPublisher({
        token: '123456789:test-publisher-token-0000000000000',
        apiUrl: telegram.url,
        channels: ['@news'],
        logger: { warn: () => undefined }
      }),
      clock,
      topics,
      template,
      newsLimit: 30
    })
    resendPost = new ResendPost({
      posts,
      items,
      deliver: publishRunPost,
      clock,
      topics,
      sources: sourcesOf([aSource({ search: () => Promise.resolve([]) })])
    })
  })
  beforeEach(() => {
    now = new Date('2026-12-02T05:00:00Z')
  })
  afterEach(() => {
    telegram.clearRequests()
    gemini.clearRequests()
  })
  afterAll(() => Promise.all([telegram.stop(), gemini.stop()]))

  const addItem = (runId: string): Promise<unknown> =>
    items.addNew([aNewsItem({ id: runId, runId, link: `https://example.com/${runId}`, title: 'НБУ зберіг ставку' })])
  const sentTexts = (): string[] =>
    telegram.calls(TelegramMethod.SendMessage).map((call) => String(call.params['text']))
  const refuseNext = (): void => {
    telegram.failNext(TelegramMethod.SendMessage, { error_code: 400, description: 'Bad Request: ENTITIES_TOO_LONG' })
  }

  it('gives the model the texts of the posts before, newest first, and none for a post stored without one', async () => {
    await posts.add({
      runId: 'old-run',
      listedItemIds: ['old'],
      skippedItemIds: [],
      composedAt: new Date('2026-12-01T05:00:00Z')
    })
    for (const [day, text] of ['Ви сильні', 'Обійміть близьких', 'Відпочиньте'].entries()) {
      now = new Date(Date.UTC(2026, 11, 2 + day, 5))
      await addItem(`run-${String(day)}`)
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ text }))
      gemini.queueReply(GeminiRoute.GenerateContent, passes('t1', 't2'))
      expect(await publishRunPost.publish(`run-${String(day)}`)).toMatchObject({
        outcome: PublishOutcome.Published,
        post: { generatedText: text }
      })
    }

    const requests = gemini.requestsOf(GeminiRoute.GenerateContent).map((request) => JSON.stringify(request.body))
    expect(requests).toHaveLength(6)
    const escaped = (value: unknown): string => JSON.stringify(JSON.stringify(value)).slice(2, -2)
    expect(requests[0]).toContain(escaped({ earlierTexts: [] }))
    expect(requests[4]).toContain(escaped({ earlierTexts: ['Обійміть близьких', 'Ви сильні'] }))
    expect(requests[4]).toContain('Напиши добрі слова.')
    expect(requests[4]).not.toContain('НБУ зберіг ставку')
    expect(sentTexts().map((text) => text.split('\n').at(-1))).toEqual([
      '<tg-spoiler>💬 Ви сильні</tg-spoiler>',
      '<tg-spoiler>💬 Обійміть близьких</tg-spoiler>',
      '<tg-spoiler>💬 Відпочиньте</tg-spoiler>'
    ])
  })

  it('shows the stored text when the post is sent again, with no request for a new one', async () => {
    await addItem('run-1')
    gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ text: 'Ви сильні' }))
    gemini.queueReply(GeminiRoute.GenerateContent, passes('t1', 't2'))
    refuseNext()
    const refused = await publishRunPost.publish('run-1')
    expect(refused.outcome).toBe(PublishOutcome.NotDelivered)
    const id = 'post' in refused ? refused.post.id : ''
    expect(await posts.findById(id)).toMatchObject({ generatedText: 'Ви сильні' })
    telegram.clearRequests()
    gemini.clearRequests()

    gemini.queueReply(GeminiRoute.GenerateContent, passes('t1'))
    expect(await resendPost.resend(id)).toMatchObject({ outcome: PublishOutcome.Published })

    expect(gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(1)
    expect(sentTexts()[0]).toContain('<tg-spoiler>💬 Ви сильні</tg-spoiler>')
    expect(await posts.findById(id)).toMatchObject({ state: 'published', generatedText: 'Ви сильні' })
  })

  it('shows the fallback when a post stored before there were generated texts is sent again', async () => {
    await addItem('run-1')
    const old = await posts.add({ runId: 'run-1', listedItemIds: ['run-1'], skippedItemIds: [], composedAt: now })
    gemini.queueReply(GeminiRoute.GenerateContent, passes('t1'))

    expect(await resendPost.resend(old.id)).toMatchObject({ outcome: PublishOutcome.Published })

    expect(gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(1)
    expect(sentTexts()[0]).toContain('<tg-spoiler>💬 Бережіть себе</tg-spoiler>')
  })
})
