import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import type { NewsItemRepository } from '../../../../src/application/ports/news-item-repository'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import type { Publication, Publisher } from '../../../../src/application/ports/publisher'
import {
  PublishOutcome,
  PublishRunPost,
  type PublishRunPostDependencies
} from '../../../../src/application/post/publish-run-post'
import { WriteGeneratedText } from '../../../../src/application/writing/write-generated-text'
import { WritePost } from '../../../../src/application/writing/write-post'
import type { Channel } from '../../../../src/domain/channel'
import type { NewsItem } from '../../../../src/domain/news-item'
import { NewsItemState } from '../../../../src/domain/news-item-state'
import { Network } from '../../../../src/domain/network'
import type { Post, PostFields } from '../../../../src/domain/post'
import { composePost } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { NO_WRITING } from '../../../../src/domain/post-writing'
import { PostBlockKind, type RenderedPost } from '../../../../src/domain/render-post'
import type { Topic } from '../../../../src/domain/topic'
import { aFilledFixedItem } from '../../../support/builders/fixed-item'
import { aNewsItem } from '../../../support/builders/news-item'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { runsFrom } from '../../../support/fakes/run-windows'

const silent = { info: () => undefined, warn: () => undefined }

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
  earlierTexts: readonly string[] = []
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
  lastGeneratedTexts(): Promise<readonly string[]> {
    return Promise.resolve(this.earlierTexts)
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
const ok = (ref: string): object => ({ ref, problems: [], corrected: null, ukrainian: true })

/** A writer that writes nothing, so that the model answers only the language check. */
const writesNothing = { write: () => Promise.resolve(NO_WRITING) }

function setUp(
  options: {
    items?: NewsItem[]
    publication?: Publication
    newsLimit?: number
    template?: PostTemplate
    writes?: boolean
    runs?: PublishRunPostDependencies['runs']
  } = {}
): {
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
  const runs = options.runs ?? runsFrom(now)
  const useCase = new PublishRunPost({
    items,
    runs,
    posts,
    writePost: options.writes === true ? new WritePost(model, silent) : writesNothing,
    writeGeneratedText: new WriteGeneratedText(model, posts),
    checkLanguage: new CheckPostLanguage(model, posts, clock, rules, { info: () => undefined, warn: () => undefined }),
    publisher,
    clock,
    topics,
    template: options.template ?? template,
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
        lines: ['• НБУ зберіг ставку', '• Бюджет ухвалено']
      },
      { kind: PostBlockKind.Quote, heading: '<b>ЗСУ</b>', lines: ['• Нові дрони для ЗСУ'] }
    ])
    expect(items.saved.every((item) => item.state === NewsItemState.Listed)).toBe(true)
  })

  it('puts the run’s fixed items in their topics, unchecked and unwritten by the model, and stores only the news items (task 8.6)', async () => {
    const { useCase, publisher, posts, model } = setUp({ items: [drones] })
    model.reply({ answer: { texts: [ok('t1')] } })

    await useCase.publish('run-1', [aFilledFixedItem({ emoji: undefined, label: 'НБУ' })])

    expect(publisher.published[0]?.blocks.slice(1)).toEqual([
      {
        kind: PostBlockKind.Quote,
        heading: '<b>Економіка</b>',
        lines: ['• НБУ: долар — <code>45,21</code> грн, євро — <code>49,11</code> грн']
      },
      { kind: PostBlockKind.Quote, heading: '<b>ЗСУ</b>', lines: ['• Нові дрони для ЗСУ'] }
    ])
    expect(posts.stored.get('POST01')).toMatchObject({ listedItemIds: ['drones'] })
    expect(model.requests).toHaveLength(1)
    expect(String(model.requests[0]?.input)).not.toContain('НБУ')
  })

  it('refuses a post whose search run is not stored, before the model is asked (task 6.13)', async () => {
    const { useCase, publisher, model } = setUp({ runs: { findById: () => Promise.resolve(undefined) } })

    await expect(useCase.publish('run-1')).rejects.toThrow('the search run run-1 of the post POST01 is not stored')

    expect(model.requests).toEqual([])
    expect(publisher.published).toEqual([])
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
      { answer: { texts: [{ ref: 't1', problems: ['a letter ы'], corrected: 'Новини дня', ukrainian: true }] } },
      { answer: { texts: [ok('t1')] } }
    )

    await useCase.publish('run-1')

    expect(publisher.published[0]?.blocks[1]).toMatchObject({ lines: ['• Новини дня'] })
  })

  it('stores a post that fails the check as rejected and publishes nothing', async () => {
    const { useCase, publisher, posts, model } = setUp({ items: [aNewsItem({ id: 'ru', title: 'Новыны дня' })] })
    const wrong = { answer: { texts: [{ ref: 't1', problems: ['a letter ы'], corrected: 'Новыны', ukrainian: true }] } }
    model.reply(wrong, wrong)

    const result = await useCase.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Rejected)
    expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Rejected })
    expect(publisher.published).toEqual([])
  })

  it('leaves out an item that stays Russian, storing it as skipped, and publishes the rest (I-16)', async () => {
    const { useCase, publisher, posts, items, model } = setUp()
    const foreign = { ref: 't2', problems: ['російською'], corrected: null, ukrainian: false }
    const wrong = { answer: { texts: [ok('t1'), foreign, ok('t3')] } }
    model.reply(wrong, wrong)

    const result = await useCase.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Published)
    expect(posts.stored.get('POST01')).toMatchObject({
      state: PostState.Published,
      listedItemIds: ['rate', 'drones'],
      skippedItemIds: ['budget']
    })
    expect(items.saved.at(-1)).toMatchObject({ id: 'budget', state: NewsItemState.Skipped })
    expect(publisher.published[0]?.blocks.slice(1)).toMatchObject([
      { lines: ['• НБУ зберіг ставку'] },
      { lines: ['• Нові дрони для ЗСУ'] }
    ])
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

  describe('with the generated line of the footer (task 6.14)', () => {
    const generatedTemplate: PostTemplate = {
      ...template,
      footer: [
        { text: '💬 {generated}', style: 'spoiler', prompt: 'Добрі слова', fallback: 'Бережіть себе', maxLength: 30 },
        { text: '#дайджест', style: 'plain' }
      ]
    }
    const footerOf = (publisher: FakePublisher): unknown => publisher.published[0]?.blocks.at(-1)
    const footer = (text: string): object => ({
      kind: PostBlockKind.Lines,
      lines: [`<tg-spoiler>💬 ${text}</tg-spoiler>`, '#дайджест']
    })
    const set = (publication?: Publication): ReturnType<typeof setUp> =>
      setUp({ items: [drones], template: generatedTemplate, ...(publication === undefined ? {} : { publication }) })

    it('shows the text the model wrote, checked with the titles, and stores it with the post', async () => {
      const { useCase, publisher, posts, model } = set()
      model.reply({ answer: { text: ' Ви —  сильні & добрі ' } }, { answer: { texts: [ok('t1'), ok('t2')] } })

      const result = await useCase.publish('run-1')

      expect(result).not.toHaveProperty('generatedTextProblem')
      expect(footerOf(publisher)).toEqual(footer('Ви — сильні &amp; добрі'))
      expect(posts.stored.get('POST01')).toMatchObject({
        state: PostState.Published,
        generatedText: 'Ви — сильні & добрі'
      })
      expect(model.requests[1]?.input).toContain('Ви — сильні & добрі')
    })

    it('stores the text of a post that reaches no channel, for its resend', async () => {
      const failure = { channel: telegram('@a'), reason: 'Forbidden', messageIds: [] }
      const { useCase, posts, model } = set({ delivered: [], failed: [failure] })
      model.reply({ answer: { text: 'Ви сильні' } }, { answer: { texts: [ok('t1'), ok('t2')] } })

      expect(await useCase.publish('run-1')).toMatchObject({ outcome: PublishOutcome.NotDelivered })

      expect(posts.stored.get('POST01')).toMatchObject({ state: PostState.Composed, generatedText: 'Ви сильні' })
    })

    it.each([
      [
        'the request fails',
        [{ failure: new LanguageModelFailed('overloaded') }, { answer: { texts: [ok('t1')] } }],
        'the language model failed: overloaded'
      ],
      ['the text is empty', [{ answer: { text: ' … ' } }, { answer: { texts: [ok('t1')] } }], 'the text is empty'],
      [
        'the text is too long',
        [{ answer: { text: 'я'.repeat(31) } }, { answer: { texts: [ok('t1')] } }],
        'the text has 31 characters, over the limit of 30'
      ],
      [
        'the text repeats an earlier one',
        [{ answer: { text: 'Обійміть, близьких' } }, { answer: { texts: [ok('t1')] } }],
        'the text repeats the one of an earlier post'
      ],
      [
        'the text fails the language check',
        [
          { answer: { text: 'Берегите себя' } },
          { answer: { texts: [ok('t1'), { ref: 't2', problems: ['російською'], corrected: null, ukrainian: false }] } },
          { answer: { texts: [{ ref: 't1', problems: ['російською'], corrected: null, ukrainian: false }] } }
        ],
        'the text did not pass the language check'
      ],
      [
        'the correction repeats an earlier text',
        [
          { answer: { text: 'Обійміть близкіх' } },
          {
            answer: {
              texts: [ok('t1'), { ref: 't2', problems: ['слово'], corrected: 'Обійміть близьких', ukrainian: true }]
            }
          },
          { answer: { texts: [ok('t1')] } }
        ],
        'the text repeats the one of an earlier post'
      ]
    ])('publishes the post with the fallback and says why when %s', async (_case, replies, problem) => {
      const { useCase, publisher, posts, model } = set()
      posts.earlierTexts = ['Обійміть близьких!']
      model.reply(...replies)

      expect(await useCase.publish('run-1')).toMatchObject({
        outcome: PublishOutcome.Published,
        generatedTextProblem: problem
      })

      expect(footerOf(publisher)).toEqual(footer('Бережіть себе'))
      expect(posts.stored.get('POST01')).not.toHaveProperty('generatedText')
    })

    it('publishes the post with the fallback when the store cannot keep the text', async () => {
      const { useCase, publisher, posts, model } = set()
      const save = posts.save.bind(posts)
      jest
        .spyOn(posts, 'save')
        .mockRejectedValueOnce(new StoreFailed('save the post POST01', new Error('down')))
        .mockImplementation(save)
      model.reply({ answer: { text: 'Ви сильні' } }, { answer: { texts: [ok('t1'), ok('t2')] } })

      expect(await useCase.publish('run-1')).toMatchObject({
        outcome: PublishOutcome.Published,
        generatedTextProblem: 'the store failed to save the post POST01'
      })
      expect(footerOf(publisher)).toEqual(footer('Бережіть себе'))
    })

    it('does not hide an unexpected error while the text is kept', async () => {
      const { useCase, posts, model } = set()
      jest.spyOn(posts, 'save').mockRejectedValueOnce(new Error('a bug'))
      model.reply({ answer: { text: 'Ви сильні' } }, { answer: { texts: [ok('t1'), ok('t2')] } })

      await expect(useCase.publish('run-1')).rejects.toThrow('a bug')
    })
  })

  describe('with what the model writes (task 6.11)', () => {
    const withSummary: PostTemplate = {
      ...template,
      summary: { text: 'Коротко:', style: 'bold' },
      item: { text: '{emoji} {title}', style: 'plain', emoji: '▪️' }
    }
    const items = [aNewsItem({ id: 'rate', title: 'Курс долара — 45,21 грн', placement: { topicId: 'economy' } })]
    const writing = {
      items: [{ ref: 'i1', emoji: '💵', numbers: ['45,21'], dates: [] }],
      summary: { text: 'Долар коштує 45,21 грн', numbers: ['45,21'], dates: [] }
    }

    it('asks the model once before the check, which checks the summary too, and renders the emoji, the highlights and the summary', async () => {
      const { useCase, publisher, model } = setUp({ items, template: withSummary, writes: true })
      model.reply({ answer: writing }, { answer: { texts: [ok('t1'), ok('t2')] } })

      const result = await useCase.publish('run-1')

      expect(result).toMatchObject({ outcome: PublishOutcome.Published })
      expect(result).not.toHaveProperty('writingProblem')
      expect(model.requests).toHaveLength(2)
      expect(model.requests[1]?.input).toContain('Долар коштує 45,21 грн')
      expect(publisher.published[0]?.blocks.slice(1, 3)).toEqual([
        {
          kind: PostBlockKind.Lines,
          lines: ['<blockquote><b>Коротко:</b> Долар коштує <code>45,21</code> грн</blockquote>']
        },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>Економіка</b>',
          lines: ['💵 Курс долара — <code>45,21</code> грн']
        }
      ])
    })

    it('publishes the summary as the language check corrected it, with the highlights it still holds', async () => {
      const { useCase, publisher, model } = setUp({ items, template: withSummary, writes: true })
      model.reply(
        { answer: writing },
        {
          answer: {
            texts: [ok('t1'), { ref: 't2', problems: ['тире'], corrected: 'Долар — 45,21 грн', ukrainian: true }]
          }
        },
        { answer: { texts: [ok('t1'), ok('t2')] } }
      )

      await useCase.publish('run-1')

      expect(publisher.published[0]?.blocks[1]).toEqual({
        kind: PostBlockKind.Lines,
        lines: ['<blockquote><b>Коротко:</b> Долар — <code>45,21</code> грн</blockquote>']
      })
    })

    it('publishes the post without a summary that stays Russian after both corrections (I-16)', async () => {
      const { useCase, publisher, model } = setUp({ items, template: withSummary, writes: true })
      const wrong = { texts: [ok('t1'), { ref: 't2', problems: ['російською'], corrected: null, ukrainian: false }] }
      model.reply({ answer: writing }, { answer: wrong }, { answer: wrong })

      expect(await useCase.publish('run-1')).toMatchObject({ outcome: PublishOutcome.Published })
      expect(publisher.published[0]?.blocks).toHaveLength(2)
    })

    it('publishes the post without what the model writes when it gives no usable answer, and says why', async () => {
      const { useCase, publisher, model } = setUp({ items, template: withSummary, writes: true })
      model.reply({ failure: new LanguageModelFailed('the model is overloaded') }, { answer: { texts: [ok('t1')] } })

      const result = await useCase.publish('run-1')

      expect(result).toMatchObject({
        outcome: PublishOutcome.Published,
        writingProblem: 'the language model failed: the model is overloaded'
      })
      expect(publisher.published[0]?.blocks).toHaveLength(2)
      expect(publisher.published[0]?.blocks[1]).toMatchObject({ lines: ['▪️ Курс долара — 45,21 грн'] })
    })

    it('says why on a rejected or undelivered post too', async () => {
      const failure = { channel: telegram('@a'), reason: 'Forbidden', messageIds: [] }
      const undelivered = setUp({
        items,
        template: withSummary,
        writes: true,
        publication: { delivered: [], failed: [failure] }
      })
      undelivered.model.reply({ failure: new LanguageModelFailed('no answer') }, { answer: { texts: [ok('t1')] } })
      expect(await undelivered.useCase.publish('run-1')).toMatchObject({
        outcome: PublishOutcome.NotDelivered,
        writingProblem: 'the language model failed: no answer'
      })

      const rejected = setUp({ items, template: withSummary, writes: true })
      const wrong = { texts: [{ ref: 't1', problems: ['російською'], corrected: null, ukrainian: false }] }
      rejected.model.reply({ failure: new LanguageModelFailed('no answer') }, { answer: wrong }, { answer: wrong })
      expect(await rejected.useCase.publish('run-1')).toMatchObject({
        outcome: PublishOutcome.Rejected,
        writingProblem: 'the language model failed: no answer'
      })
    })

    it('does not hide an unexpected error of the writing', async () => {
      const { useCase, model } = setUp({ items, template: withSummary, writes: true })
      model.reply({ failure: new Error('a bug') })

      await expect(useCase.publish('run-1')).rejects.toThrow('a bug')
    })
  })
})
