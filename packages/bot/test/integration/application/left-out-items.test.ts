import { CheckPostLanguage } from '../../../src/application/language/check-post-language'
import { PublishOutcome, PublishRunPost } from '../../../src/application/post/publish-run-post'
import { WriteGeneratedText } from '../../../src/application/writing/write-generated-text'
import { NewsItemState } from '../../../src/domain/news-item-state'
import { Network } from '../../../src/domain/network'
import { PostState } from '../../../src/domain/post-state'
import { NO_WRITING } from '../../../src/domain/post-writing'
import { MongoNewsItemRepository } from '../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { MongoPostRepository } from '../../../src/infrastructure/mongodb/mongo-post-repository'
import { aNewsItem } from '../../support/builders/news-item'
import { FakeLanguageModel } from '../../support/fakes/fake-language-model'
import { runsFrom } from '../../support/fakes/run-windows'
import { useTestDatabase } from '../support/test-database'

const now = new Date('2026-12-08T10:00:00Z')

describe('a post with an item that is not in Ukrainian, against the store (I-16)', () => {
  const db = useTestDatabase()

  it('is published without it, and stores the item and the post as having skipped it', async () => {
    const posts = new MongoPostRepository(db(), Math.random)
    const items = new MongoNewsItemRepository(db())
    await posts.ensureIndexes()
    await items.addNew([
      aNewsItem({ id: 'rate', link: 'https://example.com/rate', title: 'НБУ зберіг ставку', importance: 5 }),
      aNewsItem({ id: 'metro', link: 'https://example.com/metro', title: 'Kyiv opens a station', importance: 4 })
    ])
    const model = new FakeLanguageModel()
    const texts = [
      { ref: 't1', problems: [], corrected: null, ukrainian: true },
      { ref: 't2', problems: ['англійською'], corrected: null, ukrainian: false }
    ]
    model.reply({ answer: { texts } }, { answer: { texts } })
    const clock = { now: () => now }
    const channel = { network: Network.Telegram, address: '@news' }
    const publishRunPost = new PublishRunPost({
      items,
      posts,
      runs: runsFrom(now),
      writePost: { write: () => Promise.resolve(NO_WRITING) },
      writeGeneratedText: new WriteGeneratedText(model, posts),
      checkLanguage: new CheckPostLanguage(
        model,
        posts,
        clock,
        { nonUkrainianLetters: [], notes: [] },
        { info: () => undefined, warn: () => undefined }
      ),
      publisher: { publish: () => Promise.resolve({ delivered: [{ channel, messageIds: ['1'] }], failed: [] }) },
      clock,
      topics: [{ id: 'economy', name: 'Економіка', parts: [] }],
      template: {
        header: { text: 'Новини', style: 'bold' },
        topic: { text: '{name}', style: 'bold' },
        topicPart: { text: '{name}', style: 'italic' },
        item: { text: '• {title}', style: 'plain' }
      },
      newsLimit: 30
    })

    const result = await publishRunPost.publish('run-1')

    expect(result.outcome).toBe(PublishOutcome.Published)
    const id = 'post' in result ? result.post.id : ''
    expect(await posts.findById(id)).toMatchObject({
      state: PostState.Published,
      listedItemIds: ['rate'],
      skippedItemIds: ['metro']
    })
    expect((await items.ofRun('run-1')).map((item) => [item.id, item.state])).toEqual([
      ['rate', NewsItemState.Listed],
      ['metro', NewsItemState.Skipped]
    ])
  })
})
