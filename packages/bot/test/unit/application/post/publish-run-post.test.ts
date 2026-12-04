import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import type { NewsItemRepository } from '../../../../src/application/ports/news-item-repository'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import type { Publication, Publisher } from '../../../../src/application/ports/publisher'
import { PublishOutcome, PublishRunPost } from '../../../../src/application/post/publish-run-post'
import type { Channel } from '../../../../src/domain/channel'
import type { NewsItem } from '../../../../src/domain/news-item'
import { NewsItemState } from '../../../../src/domain/news-item-state'
import { Network } from '../../../../src/domain/network'
import type { Post, PostFields } from '../../../../src/domain/post'
import { composePost } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { PostBlockKind, type RenderedPost } from '../../../../src/domain/render-post'
import type { Topic } from '../../../../src/domain/topic'
import { aNewsItem } from '../../../support/builders/news-item'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'

const now = new Date('2026-12-02T07:05:00Z')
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
const rules = { nonUkrainianLetters: ['ы'], notes: [] }
const telegram = (address: string): Channel => ({ network: Network.Telegram, address })

class MemoryItems implements Pick<NewsItemRepository, 'ofRun' | 'saveStates'> {
  saved: NewsItem[] = []
  constructor(private readonly items: NewsItem[]) {}
  ofRun(): Promise<readonly NewsItem[]> {
    return Promise.resolve(this.items)
  }
  saveStates(items: readonly NewsItem[]): Promise<void> {
    this.saved.push(...items)
    return Promise.resolve()
  }
}

class MemoryPosts implements PostRepository {
  readonly stored = new Map<string, Post>()
  add(fields: Omit<PostFields, 'id'>): Promise<ReturnType<typeof composePost>> {
    const post = composePost({ ...fields, id: 'POST01' })
    this.stored.set(post.id, post)
    return Promise.resolve(post)
  }
  save(post: Post): Promise<void> {
    this.stored.set(post.id, post)
    return Promise.resolve()
  }
  findById(): never {
    throw new Error('not used')
  }
  publishedBefore(): never {
    throw new Error('not used')
  }
}

class FakePublisher implements Publisher {
  readonly published: RenderedPost[] = []
  constructor(private readonly publication: Publication) {}
  publish(post: RenderedPost): Promise<Publication> {
    this.published.push(post)
    return Promise.resolve(this.publication)
  }
}

const delivered: Publication = {
  delivered: [
    { channel: telegram('@a'), messageIds: ['1', '2'] },
    { channel: telegram('@b'), messageIds: ['3'] }
  ],
  failed: []
}

const rate = aNewsItem({ id: 'rate', title: 'НБУ зберіг ставку', importance: 3, placement: { topicId: 'economy' } })
const drones = aNewsItem({ id: 'drones', title: 'Нові дрони для ЗСУ', importance: 5, placement: { topicId: 'army' } })
const budget = aNewsItem({ id: 'budget', title: 'Бюджет ухвалено', importance: 1, placement: { topicId: 'economy' } })
const ok = (ref: string): object => ({ ref, problems: [], corrected: null })

function setUp(options: { items?: NewsItem[]; publication?: Publication; newsLimit?: number } = {}): {
  items: MemoryItems
  posts: MemoryPosts
  model: FakeLanguageModel
  publisher: FakePublisher
  useCase: PublishRunPost
} {
  const items = new MemoryItems(options.items ?? [rate, drones, budget])
  const posts = new MemoryPosts()
  const model = new FakeLanguageModel()
  const publisher = new FakePublisher(options.publication ?? delivered)
  const clock = { now: () => now }
  const useCase = new PublishRunPost({
    items,
    posts,
    checkLanguage: new CheckPostLanguage(model, posts, clock, rules),
    publisher,
    clock,
    topics,
    template,
    newsLimit: options.newsLimit ?? 30
  })
  return { items, posts, model, publisher, useCase }
}

describe('PublishRunPost', () => {
  it('makes no post for a run that took no news item, and publishes nothing', async () => {
    const { useCase, publisher, posts, model } = setUp({ items: [] })

    expect(await useCase.publish('run-1')).toEqual({ outcome: PublishOutcome.NoPost })
    expect(publisher.published).toEqual([])
    expect(posts.stored.size).toBe(0)
    expect(model.requests).toEqual([])
  })

  it('composes, checks, renders in topic order and publishes, storing the post with every message id', async () => {
    const { useCase, publisher, posts, model, items } = setUp()
    model.reply({ answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } })

    const result = await useCase.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Published)
    const stored = posts.stored.get('POST01')
    expect(stored).toMatchObject({
      state: PostState.Published,
      listedItemIds: ['rate', 'budget', 'drones'],
      skippedItemIds: [],
      publishedAt: now,
      messages: delivered.delivered
    })
    expect(publisher.published[0]?.blocks).toEqual([
      { kind: PostBlockKind.Lines, lines: ['<b>Новини за 2 грудня</b>'] },
      {
        kind: PostBlockKind.Quote,
        heading: '<b>Економіка</b>',
        lines: ['• НБУ зберіг ставку', '', '• Бюджет ухвалено']
      },
      { kind: PostBlockKind.Quote, heading: '<b>ЗСУ</b>', lines: ['• Нові дрони для ЗСУ'] }
    ])
    expect(items.saved.every((item) => item.state === NewsItemState.Listed)).toBe(true)
  })

  it('lists the most important within the news limit and stores the others as skipped', async () => {
    const { useCase, posts, model, items } = setUp({ newsLimit: 2 })
    model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })

    await useCase.publish('run-1')

    expect(posts.stored.get('POST01')).toMatchObject({ listedItemIds: ['rate', 'drones'], skippedItemIds: ['budget'] })
    expect(items.saved.map((item) => [item.id, item.state])).toEqual([
      ['rate', NewsItemState.Listed],
      ['drones', NewsItemState.Listed],
      ['budget', NewsItemState.Skipped]
    ])
  })

  it('publishes the corrected texts of the language check', async () => {
    const { useCase, publisher, model } = setUp({ items: [aNewsItem({ id: 'ru', title: 'Новыны дня' })] })
    model.reply(
      { answer: { texts: [{ ref: 't1', problems: ['a letter ы'], corrected: 'Новини дня' }] } },
      { answer: { texts: [ok('t1')] } }
    )

    await useCase.publish('run-1')

    expect(publisher.published[0]?.blocks[1]).toMatchObject({ lines: ['• Новини дня'] })
  })

  it('stores a post that fails the check as rejected and publishes nothing', async () => {
    const { useCase, publisher, posts, model } = setUp({ items: [aNewsItem({ id: 'ru', title: 'Новыны дня' })] })
    const wrong = { answer: { texts: [{ ref: 't1', problems: ['a letter ы'], corrected: 'Новыны' }] } }
    model.reply(wrong, wrong)

    const result = await useCase.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Rejected)
    expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Rejected })
    expect(publisher.published).toEqual([])
  })

  it('rejects the post with the reason when the language model gives no usable answer', async () => {
    const { useCase, publisher, posts, model } = setUp()
    model.reply({ failure: new LanguageModelFailed('the model is down') })

    const result = await useCase.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Rejected)
    expect(posts.stored.get('POST01')).toMatchObject({
      state: PostState.Rejected,
      rejectionReason: 'the language check could not be made: the language model failed: the model is down'
    })
    expect(publisher.published).toEqual([])
  })

  it('does not hide an unexpected error of the model as a rejection', async () => {
    const { useCase, model } = setUp()
    model.reply({ failure: new Error('boom') })

    await expect(useCase.publish('run-1')).rejects.toThrow('boom')
  })

  it('publishes a post that some channels took, and returns the channels that failed', async () => {
    const failure = { channel: telegram('@b'), reason: 'Forbidden', messageIds: [] }
    const { useCase, posts, model } = setUp({
      publication: { delivered: [{ channel: telegram('@a'), messageIds: ['1'] }], failed: [failure] }
    })
    model.reply({ answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } })

    const result = await useCase.publish('run-1')

    expect(result).toMatchObject({ outcome: PublishOutcome.Published, failed: [failure] })
    expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Published, missed: [failure] })
  })

  it('stores a post whose media went out in a channel whose text failed, so its media can be deleted', async () => {
    const failure = { channel: telegram('@a'), reason: 'Forbidden', messageIds: ['9'] }
    const { useCase, posts, model } = setUp({ publication: { delivered: [], failed: [failure] } })
    model.reply({ answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } })

    const result = await useCase.publish('run-1')

    expect(result).toMatchObject({ outcome: PublishOutcome.Published, failed: [failure] })
    expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Published, messages: [], missed: [failure] })
  })

  it('leaves the post composed when no channel took it', async () => {
    const failure = { channel: telegram('@a'), reason: 'Forbidden', messageIds: [] }
    const { useCase, posts, model } = setUp({ publication: { delivered: [], failed: [failure] } })
    model.reply({ answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } })

    const result = await useCase.publish('run-1')

    expect(result).toMatchObject({ outcome: PublishOutcome.NotDelivered, failed: [failure] })
    expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Composed })
  })
})
