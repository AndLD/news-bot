import { WritePost } from '../../../../src/application/writing/write-post'
import { composeDigest, type Digest } from '../../../../src/domain/digest'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { HighlightKind } from '../../../../src/domain/post-writing'
import { renderPost } from '../../../../src/domain/render-post'
import type { Topic } from '../../../../src/domain/topic'
import { GeminiLanguageModel } from '../../../../src/infrastructure/gemini/gemini-language-model'
import { aNewsItem } from '../../../support/builders/news-item'
import { createGeminiStub, GeminiRoute } from '../../../support/stubs/replay-stub'

const silent = { info: () => undefined, warn: () => undefined }

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка', icon: '💰', parts: [] },
  { id: 'services', name: 'Держпослуги', icon: '⚖️', parts: [] }
]
const template: PostTemplate = {
  header: { text: 'Головне', style: 'bold' },
  summary: { text: '⚠️ Коротко:', style: 'bold' },
  topic: { text: '{icon} {name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source', emoji: '▪️' }
}

function digest(): Digest {
  const composed = composeDigest(
    [
      aNewsItem({
        id: 'rate',
        title: 'НБУ: долар — 45,21 грн',
        source: 'Мінфін',
        link: 'https://minfin.ua/r',
        importance: 5
      }),
      aNewsItem({
        id: 'pension',
        title: 'Пенсіонерам — пройти ідентифікацію до 31 грудня',
        source: 'My.ua',
        link: 'https://my.ua/p',
        importance: 4,
        placement: { topicId: 'services' }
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

describe('WritePost through the Gemini adapter', () => {
  const stub = createGeminiStub()
  let writePost: WritePost

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    writePost = new WritePost(
      new GeminiLanguageModel({ apiKey: 'gemini-test-key', apiUrl: stub.url, model: 'gemini-flash-lite-latest' }),
      silent
    )
  })

  it('writes the emoji, the highlights and the summary with a request whose input, not the schema, names the items, and asks again for the item without an emoji', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-writing.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-writing-again.json' })

    const writing = await writePost.write(digest(), template)

    const requests = stub.requestsOf(GeminiRoute.GenerateContent)
    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[1]?.body)).toContain('\\"ref\\":\\"i2\\"')
    expect(JSON.stringify(requests[1]?.body)).not.toContain('\\"ref\\":\\"i1\\"')
    const body = requests[0]?.body as { contents: unknown; generationConfig: unknown }
    for (const ref of ['i1', 'i2']) {
      expect(JSON.stringify(body.contents)).toContain(`\\"ref\\":\\"${ref}\\"`)
      expect(JSON.stringify(body.generationConfig)).not.toContain(`"${ref}"`)
    }
    expect(writing.items.get('rate')).toEqual({
      emoji: '💵',
      highlights: [{ kind: HighlightKind.Number, text: '45,21' }]
    })
    // The model's "<b>" is not an emoji: the second request gives one (I-17), and the first highlights stay
    expect(writing.items.get('pension')).toEqual({
      emoji: '🧓',
      highlights: [{ kind: HighlightKind.Date, text: 'до 31 грудня' }]
    })

    const post = renderPost(
      digest(),
      template,
      {
        at: new Date('2026-12-03T07:00:00Z'),
        window: { from: new Date('2026-12-02T15:00:00Z'), to: new Date('2026-12-03T07:00:00Z') }
      },
      writing
    )
    expect(post.blocks[1]).toEqual({
      kind: 'lines',
      lines: [
        '<blockquote><b>⚠️ Коротко:</b> Долар — <code>45,21</code> грн, ідентифікацію пенсіонерам — <u>до 31 грудня</u>.</blockquote>'
      ]
    })
    expect(post.blocks[2]).toMatchObject({
      lines: ['💵 НБУ: долар — <code>45,21</code> грн · <a href="https://minfin.ua/r">Мінфін</a>']
    })
    expect(post.blocks[3]).toMatchObject({
      lines: ['🧓 Пенсіонерам — пройти ідентифікацію <u>до 31 грудня</u> · <a href="https://my.ua/p">My.ua</a>']
    })
  })

  it('fails with the reason when the answer is malformed twice', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-malformed.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-malformed.json' })

    await expect(writePost.write(digest(), template)).rejects.toThrow('the language model failed')
  })
})
