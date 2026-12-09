import { SelectNews } from '../../../../src/application/selection/select-news'
import { GeminiLanguageModel } from '../../../../src/infrastructure/gemini/gemini-language-model'
import { labelledCandidates, ownerCriteria } from '../../../support/labelled-candidates'
import { createGeminiStub, GeminiRoute } from '../../../support/stubs/replay-stub'

const labelled = labelledCandidates()
const candidates = labelled.map(({ candidate }) => candidate)

describe('SelectNews through the Gemini adapter', () => {
  const stub = createGeminiStub()
  let selectNews: SelectNews

  beforeAll(async () => {
    await stub.start()
  })

  afterAll(async () => {
    await stub.stop()
  })

  beforeEach(() => {
    stub.clearRequests()
    selectNews = new SelectNews(
      new GeminiLanguageModel({ apiKey: 'gemini-test-key', apiUrl: stub.url, model: 'gemini-flash-lite-latest' }),
      { warn: () => undefined }
    )
  })

  it('selects the labelled candidates with one request whose input names the references and whose schema names the criteria', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-selection.json' })

    const selection = await selectNews.select(candidates, ownerCriteria())

    expect(selection.kept.map(({ candidate }) => candidate.link)).toEqual([
      'https://example.com/news/germany-aid-package',
      'https://example.com/news/iris-t-delivery',
      'https://example.com/news/nbu-rate',
      'https://example.com/news/kyiv-metro-fare',
      'https://example.com/news/reserve-plus-deferral'
    ])
    expect(selection.excluded.map(({ group }) => group)).toEqual(['Обстріли та тривоги', 'Фронт і бойові дії'])
    expect(selection.outOfScope.map(({ link }) => link)).toEqual(['https://example.com/news/fed-rate'])
    const requests = stub.requestsOf(GeminiRoute.GenerateContent)
    expect(requests).toHaveLength(1)
    const schema = JSON.stringify((requests[0]?.body as { generationConfig: unknown }).generationConfig)
    const input = JSON.stringify((requests[0]?.body as { contents: unknown }).contents)
    for (const ref of ['c1', 'c8']) {
      expect(input).toContain(`\\"ref\\":\\"${ref}\\"`)
      expect(schema).not.toContain(`"${ref}"`)
    }
    for (const value of ['armed-forces', 'systemic', 'Фронт і бойові дії']) {
      expect(schema).toContain(`"${value}"`)
    }
  })

  it('asks once more when the answer is malformed for the request, and takes the second answer', async () => {
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-selection-malformed.json' })
    stub.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-selection.json' })

    const selection = await selectNews.select(candidates, ownerCriteria())

    expect(selection.kept).toHaveLength(5)
    expect(stub.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(2)
  })
})
