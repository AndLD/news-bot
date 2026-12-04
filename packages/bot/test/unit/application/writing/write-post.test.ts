import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { WritePost } from '../../../../src/application/writing/write-post'
import { composeDigest, type Digest } from '../../../../src/domain/digest'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { NO_WRITING } from '../../../../src/domain/post-writing'
import type { Topic } from '../../../../src/domain/topic'
import { aNewsItem } from '../../../support/builders/news-item'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка', parts: [] },
  { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста' }] }
]
const template: PostTemplate = {
  header: { text: 'Новини', style: 'bold' },
  summary: { text: 'Коротко:', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', emoji: '▪️' }
}

function digest(): Digest {
  const composed = composeDigest(
    [
      aNewsItem({ id: 'rate', title: 'Долар — 45,21 грн', importance: 5, placement: { topicId: 'economy' } }),
      aNewsItem({
        id: 'metro',
        title: 'Метро до 23:00',
        importance: 4,
        placement: { topicId: 'local', partId: 'cities' }
      })
    ],
    topics,
    30
  )
  if (composed === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return composed
}

describe('WritePost', () => {
  it('asks the model once with the titles and topics of the listed items, and reads its answer by reference', async () => {
    const model = new FakeLanguageModel().reply({
      answer: {
        items: [
          { ref: 'i1', emoji: '💵', numbers: ['45,21'], dates: [] },
          { ref: 'i2', emoji: '🚇', numbers: [], dates: ['до 23:00'] }
        ],
        summary: { text: 'Долар — 45,21 грн', numbers: [], dates: [] }
      }
    })

    const writing = await new WritePost(model).write(digest(), template)

    expect(model.requests).toHaveLength(1)
    expect(JSON.parse(model.requests[0]?.input ?? '')).toEqual({
      items: [
        { ref: 'i1', topic: 'Економіка', title: 'Долар — 45,21 грн' },
        { ref: 'i2', topic: 'Локальні', title: 'Метро до 23:00' }
      ]
    })
    expect(model.requests[0]?.instruction).toContain('only from the titles')
    expect(writing.items.get('metro')).toEqual({ emoji: '🚇', highlights: [{ kind: 'date', text: 'до 23:00' }] })
    expect(writing.summary?.text).toBe('Долар — 45,21 грн')
  })

  it('leaves the summary out of a template without its label', async () => {
    const model = new FakeLanguageModel().reply({
      answer: { items: [], summary: { text: 'Підсумок', numbers: [], dates: [] } }
    })
    const { summary: _summary, ...noSummary } = template

    expect(await new WritePost(model).write(digest(), noSummary)).toEqual({ items: new Map() })
  })

  it('asks nothing when the template shows nothing the model writes, or the post lists no item', async () => {
    const model = new FakeLanguageModel()
    const { summary: _summary, ...noSummary } = template
    const plain = { ...noSummary, item: { text: '{source}', style: 'plain' as const } }

    expect(await new WritePost(model).write(digest(), plain)).toBe(NO_WRITING)
    expect(await new WritePost(model).write({ sections: [], listed: [], skipped: [] }, template)).toBe(NO_WRITING)
    expect(model.requests).toEqual([])
  })

  it('fails with LanguageModelFailed when the model gives no usable answer', async () => {
    const model = new FakeLanguageModel().reply({ answer: { items: [{ ref: 'i9' }], summary: null } })

    await expect(new WritePost(model).write(digest(), template)).rejects.toBeInstanceOf(LanguageModelFailed)
  })
})
