import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import type { Publication, Publisher } from '../../../../src/application/ports/publisher'
import { PublishOutcome, PublishRunPost } from '../../../../src/application/post/publish-run-post'
import { ResendOutcome, ResendPost } from '../../../../src/application/post/resend-post'
import { WriteGeneratedText } from '../../../../src/application/writing/write-generated-text'
import type { Channel } from '../../../../src/domain/channel'
import type { FixedItemsOfRun } from '../../../../src/domain/fixed-item'
import { Network } from '../../../../src/domain/network'
import type { NewsItem } from '../../../../src/domain/news-item'
import { composePost, publishPost, rejectPost, type Post } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { NO_WRITING } from '../../../../src/domain/post-writing'
import { PostBlockKind, type RenderedPost } from '../../../../src/domain/render-post'
import type { Topic } from '../../../../src/domain/topic'
import { aFilledFixedItem } from '../../../support/builders/fixed-item'
import { aNewsItem } from '../../../support/builders/news-item'
import { aSource, sourcesOf } from '../../../support/builders/source'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { runsFrom } from '../../../support/fakes/run-windows'

const composedAt = new Date('2026-12-05T05:03:00Z')
const now = new Date('2026-12-05T09:00:00Z')
const topics: Topic[] = [
  { id: 'economy', name: 'Економіка', parts: [] },
  { id: 'army', name: 'ЗСУ', parts: [] }
]
const template: PostTemplate = {
  header: { text: 'Новини за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title}', style: 'plain' }
}
const telegram = (address: string): Channel => ({ network: Network.Telegram, address })
const ok = (ref: string): object => ({ ref, problems: [], corrected: null, ukrainian: true })

const rate = aNewsItem({ id: 'rate', title: 'НБУ зберіг ставку', importance: 3, placement: { topicId: 'economy' } })
const drones = aNewsItem({ id: 'drones', title: 'Нові дрони для ЗСУ', importance: 5, placement: { topicId: 'army' } })
const budget = aNewsItem({ id: 'budget', title: 'Бюджет ухвалено', importance: 1, placement: { topicId: 'economy' } })
const other = aNewsItem({ id: 'other', runId: 'run-2', title: 'Інший запуск', importance: 9 })
const composed = composePost({
  id: 'ZK26BW',
  runId: 'run-1',
  listedItemIds: ['drones', 'rate'],
  skippedItemIds: ['budget'],
  composedAt
})

class MemoryPosts implements PostRepository {
  readonly stored = new Map<string, Post>()
  constructor(posts: readonly Post[]) {
    posts.forEach((post) => this.stored.set(post.id, post))
  }
  add(): never {
    throw new Error('not used')
  }
  save(post: Post): Promise<void> {
    this.stored.set(post.id, post)
    return Promise.resolve()
  }
  findById(id: string): Promise<Post | undefined> {
    return Promise.resolve(this.stored.get(id))
  }
  lastGeneratedTexts(): never {
    throw new Error('not used')
  }
  publishedBefore(): never {
    throw new Error('not used')
  }
}

class FakePublisher implements Pick<Publisher, 'publish'> {
  readonly published: RenderedPost[] = []
  constructor(private readonly publication: Publication) {}
  publish(post: RenderedPost): Promise<Publication> {
    this.published.push(post)
    return Promise.resolve(this.publication)
  }
}

const delivered: Publication = { delivered: [{ channel: telegram('@a'), messageIds: ['10', '11'] }], failed: [] }
const refused: Publication = {
  delivered: [],
  failed: [{ channel: telegram('@a'), reason: 'Telegram: 400 ENTITIES_TOO_LONG', messageIds: [] }]
}

function setUp(
  options: {
    posts?: readonly Post[]
    items?: readonly NewsItem[]
    publication?: Publication
    fixed?: FixedItemsOfRun
    template?: PostTemplate
  } = {}
): {
  posts: MemoryPosts
  model: FakeLanguageModel
  publisher: FakePublisher
  fill: jest.Mock
  useCase: ResendPost
} {
  const posts = new MemoryPosts(options.posts ?? [composed])
  const items = options.items ?? [rate, drones, budget]
  const model = new FakeLanguageModel()
  const publisher = new FakePublisher(options.publication ?? delivered)
  const clock = { now: () => now }
  const deliver = new PublishRunPost({
    runs: runsFrom(now),
    items: { ofRun: () => Promise.reject(new Error('not used')), saveStates: () => Promise.resolve() },
    posts: { add: () => Promise.reject(new Error('not used')), save: (post) => posts.save(post) },
    writePost: { write: () => Promise.resolve(NO_WRITING) },
    writeGeneratedText: new WriteGeneratedText(model, posts),
    checkLanguage: new CheckPostLanguage(
      model,
      posts,
      clock,
      { nonUkrainianLetters: ['ы'], notes: [] },
      { info: () => undefined, warn: () => undefined }
    ),
    publisher,
    clock,
    topics,
    template: options.template ?? template,
    newsLimit: 30
  })
  const fill = jest.fn(() => Promise.resolve(options.fixed ?? { filled: [], failed: [] }))
  const useCase = new ResendPost({
    posts,
    items: { ofRun: (runId) => Promise.resolve(items.filter((item) => item.runId === runId)) },
    deliver,
    clock,
    topics,
    sources: sourcesOf([aSource({ search: () => Promise.resolve([]) })]),
    fixedItems: { fill, searchesOn: () => 1 }
  })
  return { posts, model, publisher, fill, useCase }
}

describe('ResendPost', () => {
  it('publishes a composed post from its stored listed items, grouped as a run groups them, and stores it with its message ids', async () => {
    const { useCase, posts, model, publisher } = setUp({ items: [rate, drones, budget, other] })
    model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })

    const result = await useCase.resend('ZK26BW')

    expect(result).toMatchObject({ outcome: PublishOutcome.Published, failedFixedItems: [] })
    expect(posts.stored.get('ZK26BW')).toEqual(publishPost(composed, delivered.delivered, now, []))
    expect(publisher.published[0]?.blocks.slice(1)).toEqual([
      { kind: PostBlockKind.Quote, heading: '<b>Економіка</b>', lines: ['• НБУ зберіг ставку'] },
      { kind: PostBlockKind.Quote, heading: '<b>ЗСУ</b>', lines: ['• Нові дрони для ЗСУ'] }
    ])
  })

  it.each([
    ['the text stored with the post', { ...composed, generatedText: 'Ви сильні' }, 'Ви сильні'],
    ['the fallback for a post stored without one', composed, 'Бережіть себе']
  ])('shows %s in the generated line, and asks for no new one (task 6.14)', async (_case, post, shown) => {
    const footer = [{ text: '{generated}', style: 'plain', prompt: 'Добрі слова', fallback: 'Бережіть себе' }] as const
    const { useCase, model, publisher, posts } = setUp({ posts: [post], template: { ...template, footer } })
    model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })

    const result = await useCase.resend('ZK26BW')

    expect(result).not.toHaveProperty('generatedTextProblem')
    expect(publisher.published[0]?.blocks.at(-1)).toEqual({ kind: PostBlockKind.Lines, lines: [shown] })
    expect(model.requests).toHaveLength(1)
    expect(posts.stored.get('ZK26BW')).toEqual(publishPost(post, delivered.delivered, now, []))
  })

  it('fills the fixed items again for the time of the resend and names the ones left out', async () => {
    const failed = [{ itemId: 'fuel', reason: 'the search found nothing' }]
    const { useCase, model, publisher, fill } = setUp({
      items: [drones],
      posts: [{ ...composed, listedItemIds: ['drones'], skippedItemIds: [] }],
      fixed: { filled: [aFilledFixedItem({ emoji: undefined, label: 'НБУ' })], failed }
    })
    model.reply({ answer: { texts: [ok('t1')] } })

    const result = await useCase.resend('ZK26BW')

    expect(fill).toHaveBeenCalledWith(now, expect.anything())
    expect(result).toMatchObject({ outcome: PublishOutcome.Published, failedFixedItems: failed })
    expect(publisher.published[0]?.blocks[1]).toEqual({
      kind: PostBlockKind.Quote,
      heading: '<b>Економіка</b>',
      lines: ['• НБУ: долар — <code>45,21</code> грн, євро — <code>49,11</code> грн']
    })
  })

  it('stores a post with no item left in Ukrainian as rejected, and publishes nothing', async () => {
    const { useCase, posts, model, publisher } = setUp()
    const foreign = (ref: string): object => ({ ref, problems: ['російською'], corrected: null, ukrainian: false })
    const wrong = { answer: { texts: [foreign('t1'), foreign('t2')] } }
    model.reply(wrong, wrong)

    const result = await useCase.resend('ZK26BW')

    expect(result.outcome).toBe(PublishOutcome.Rejected)
    expect(posts.stored.get('ZK26BW')).toMatchObject({ state: PostState.Rejected, rejectedAt: now })
    expect(publisher.published).toEqual([])
  })

  it('leaves a post that again reaches no channel composed', async () => {
    const { useCase, posts, model } = setUp({ publication: refused })
    model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })

    const result = await useCase.resend('ZK26BW')

    expect(result).toEqual({
      outcome: PublishOutcome.NotDelivered,
      post: composed,
      failed: refused.failed,
      failedFixedItems: []
    })
    expect(posts.stored.get('ZK26BW')).toEqual(composed)
  })

  it.each([
    ['published', publishPost(composed, delivered.delivered, now)],
    ['rejected', rejectPost(composed, 'російські літери', now)]
  ])('refuses a %s post and sends nothing', async (_state, post) => {
    const { useCase, model, publisher, fill } = setUp({ posts: [post] })

    expect(await useCase.resend('ZK26BW')).toEqual({ outcome: ResendOutcome.NotComposed, state: post.state })
    expect(fill).not.toHaveBeenCalled()
    expect(model.requests).toEqual([])
    expect(publisher.published).toEqual([])
  })

  it('answers an unknown post id', async () => {
    const { useCase, publisher } = setUp()

    expect(await useCase.resend('NOPE01')).toEqual({ outcome: ResendOutcome.NotFound })
    expect(publisher.published).toEqual([])
  })

  it('fails when the news items the post lists are not stored', async () => {
    const { useCase, publisher } = setUp({ items: [] })

    await expect(useCase.resend('ZK26BW')).rejects.toThrow('the news items the post ZK26BW lists are not stored')
    expect(publisher.published).toEqual([])
  })

  it('fills no fixed item without the runner of the fixed items', async () => {
    const useCase = new ResendPost({
      posts: new MemoryPosts([composed]),
      items: { ofRun: () => Promise.resolve([rate, drones, budget]) },
      deliver: { deliver: (post) => Promise.resolve({ outcome: PublishOutcome.NotDelivered, post, failed: [] }) },
      clock: { now: () => now },
      topics,
      sources: { forRun: () => Promise.reject(new Error('not asked')) }
    })

    expect(await useCase.resend('ZK26BW')).toMatchObject({ outcome: PublishOutcome.NotDelivered, failedFixedItems: [] })
  })
})
