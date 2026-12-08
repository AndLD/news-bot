import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ApiRequestFailed } from '../../../../src/application/errors/api-request-failed'
import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { SearchFailed } from '../../../../src/application/errors/search-failed'
import { FillFixedItems, type FixedItemSearch } from '../../../../src/application/fixed-items/fill-fixed-items'
import type { JsonApi, JsonApiRequest } from '../../../../src/application/ports/json-api'
import { type ApiFixedItemSettings, FieldType } from '../../../../src/domain/fixed-item'
import type { NewsCandidate } from '../../../../src/domain/news-candidate'
import type { TimeWindow } from '../../../../src/domain/time-window'
import { aFilledFixedItem, anApiFixedItem, aSearchFixedItem } from '../../../support/builders/fixed-item'
import { aCandidate } from '../../../support/builders/selected-candidate'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'

// 22:30 UTC on 4 December is already 5 December in Kyiv (UTC+2): the post's date
const AT = new Date('2026-12-04T22:30:00Z')

const saved = (name: string): unknown =>
  JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'fixtures', 'nbu', name), 'utf8')) as unknown

/** An API that answers each address by the first answer whose key the address holds, and records the requests. */
class FakeApi implements JsonApi {
  readonly requests: JsonApiRequest[] = []

  constructor(private readonly answers: Readonly<Record<string, unknown>>) {}

  fetchJson(request: JsonApiRequest): Promise<unknown> {
    this.requests.push(request)
    const key = Object.keys(this.answers).find((part) => request.url.includes(part))
    const answer = key === undefined ? undefined : this.answers[key]
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  }
}

function fillerOf(api: JsonApi, items = [anApiFixedItem()]): { fill: FillFixedItems; warnings: object[] } {
  const warnings: object[] = []
  const fill = new FillFixedItems({
    items,
    api,
    model: new FakeLanguageModel(),
    log: { warn: (fields) => warnings.push(fields) }
  })
  return { fill, warnings }
}

/** A run's search that no API item asks. */
const NO_SEARCH = {
  search: (): never => {
    throw new Error('not asked')
  }
}

const RATES = { 'valcode=USD': saved('exchange-usd.json'), 'valcode=EUR': saved('exchange-eur.json') }

describe('the generic runner of the fixed items', () => {
  it('fills an item from its requests for the post’s date: the paths, the format, the highlights and the link', async () => {
    const api = new FakeApi(RATES)
    const { fill, warnings } = fillerOf(api)

    const result = await fill.fill(AT, NO_SEARCH)

    expect(result).toEqual({
      filled: [aFilledFixedItem({ link: 'https://bank.gov.ua/ua/markets/exchangerates?date=05.12.2026&period=daily' })],
      failed: []
    })
    expect(api.requests).toEqual([
      {
        method: 'GET',
        url: 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&date=20261205&json',
        timeoutMs: 1000,
        retries: 0
      },
      {
        method: 'GET',
        url: 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&date=20261205&json',
        timeoutMs: 1000,
        retries: 0
      }
    ])
    expect(warnings).toEqual([])
  })

  it('adds the query parameters and the body of a POST, with their variables', async () => {
    const item = anApiFixedItem('https://api.example.com', {
      text: 'Індекс: {value}',
      requests: [
        {
          id: 'main',
          method: 'POST',
          url: 'https://api.example.com/index?lang=uk',
          query: { day: '{date:yyyy-MM-dd}' },
          body: { on: '{date:dd.MM.yyyy}', kind: 'daily' }
        }
      ],
      fields: [{ name: 'value', request: 'main', path: '$.value', type: FieldType.Text }]
    })
    const api = new FakeApi({ '/index': { value: 'ясно' } })
    const { fill } = fillerOf(api, [item])

    const { filled } = await fill.fill(AT, NO_SEARCH)

    expect(filled[0]?.text).toEqual([{ text: 'Індекс: ' }, { text: 'ясно' }])
    expect(api.requests[0]).toEqual({
      method: 'POST',
      url: 'https://api.example.com/index?lang=uk&day=2026-12-05',
      body: { on: '05.12.2026', kind: 'daily' },
      timeoutMs: 1000,
      retries: 0
    })
  })

  it('leaves out an item whose request fails, with the reason, and fills the others', async () => {
    const other = anApiFixedItem('https://other.example.com', { id: 'other', topicId: 'energy' })
    const api = new FakeApi({
      'bank.gov.ua': new ApiRequestFailed('the API answered with status 503'),
      'other.example.com': saved('exchange-usd.json')
    })
    const { fill, warnings } = fillerOf(api, [anApiFixedItem(), other])

    const result = await fill.fill(AT, NO_SEARCH)

    expect(result.failed).toEqual([{ itemId: 'nbu-rates', reason: 'the API answered with status 503' }])
    expect(result.filled.map((item) => item.id)).toEqual(['other'])
    expect(warnings).toEqual([{ fixedItem: 'nbu-rates', reason: 'the API answered with status 503' }])
  })

  it('leaves out an item whose answer has nothing at a field’s path, as the NBU answers a date it has no rates for', async () => {
    const { fill } = fillerOf(new FakeApi({ 'valcode=USD': [], 'valcode=EUR': saved('exchange-eur.json') }))

    expect((await fill.fill(AT, NO_SEARCH)).failed).toEqual([
      { itemId: 'nbu-rates', reason: 'the answer of "usd" has nothing at $[0].rate for {USD}' }
    ])
  })

  it('leaves out an item with a field that fails its check', async () => {
    const { fill } = fillerOf(
      new FakeApi({ 'valcode=USD': [{ rate: 4521 }], 'valcode=EUR': saved('exchange-eur.json') })
    )

    expect((await fill.fill(AT, NO_SEARCH)).failed).toEqual([
      { itemId: 'nbu-rates', reason: '{USD}: 4521 is out of its range 10–1000' }
    ])
  })

  it('shows a field with no highlight plain, and gives an item with no emoji none of its own', async () => {
    const plain = anApiFixedItem()
    const item: { -readonly [Key in keyof ApiFixedItemSettings]: ApiFixedItemSettings[Key] } = {
      ...plain,
      fields: plain.fields.map((field) => ({
        name: field.name,
        request: field.request,
        path: field.path,
        type: FieldType.Text
      }))
    }
    delete item.emoji
    const { filled } = await fillerOf(new FakeApi({ 'valcode=USD': [{ rate: 'a' }], 'valcode=EUR': [{ rate: 'b' }] }), [
      item
    ]).fill.fill(AT, NO_SEARCH)

    expect(filled[0]?.text).toEqual([
      { text: 'НБУ: долар — ' },
      { text: 'a' },
      { text: ' грн, євро — ' },
      { text: 'b' },
      { text: ' грн' }
    ])
    expect(filled[0]).not.toHaveProperty('emoji')
  })

  it('lets an error that is no failure of the API or of a field through', async () => {
    const { fill } = fillerOf(new FakeApi({ 'valcode=USD': new TypeError('a bug') }))

    await expect(fill.fill(AT, NO_SEARCH)).rejects.toThrow('a bug')
  })
})

/** A run's search that answers every query with `found`, or fails, and records what it was asked. */
class FakeSearch implements FixedItemSearch {
  readonly asked: { query: string; window: TimeWindow; terms: readonly string[]; sourceIds: readonly string[] }[] = []
  constructor(private readonly found: NewsCandidate[] | Error) {}
  search(
    query: string,
    window: TimeWindow,
    terms: readonly string[],
    sourceIds: readonly string[]
  ): Promise<NewsCandidate[]> {
    this.asked.push({ query, window, terms, sourceIds })
    return this.found instanceof Error ? Promise.reject(this.found) : Promise.resolve(this.found)
  }
}

describe('the fixed items filled from a search (task 8.7)', () => {
  const results = [
    aCandidate('a', {
      title: 'Генштаб: втрати ворога',
      summary: 'Ворог втратив 1 230 осіб за добу.',
      source: 'Укрінформ'
    }),
    aCandidate('b', { title: 'Втрати ворога за добу', summary: 'За добу — 1230 осіб.', source: 'Мілітарний' })
  ]
  const setUp = (
    found: NewsCandidate[] | Error,
    ...replies: ({ answer: unknown } | { failure: Error })[]
  ): { fill: FillFixedItems; model: FakeLanguageModel; search: FakeSearch; warnings: object[] } => {
    const model = new FakeLanguageModel().reply(...replies)
    const warnings: object[] = []
    const fill = new FillFixedItems({
      items: [aSearchFixedItem({ sources: ['google-news'] })],
      api: new FakeApi({}),
      model,
      log: { warn: (fields) => warnings.push(fields) }
    })
    return { fill, model, search: new FakeSearch(found), warnings }
  }

  it('searches its query over its look-back, and fills its fields from the result the model names, linked to that article', async () => {
    const { fill, model, search } = setUp(results, { answer: { ref: 'r2', values: { personnel: '1230' } } })

    const { filled, failed } = await fill.fill(AT, search)

    expect(failed).toEqual([])
    expect(filled).toEqual([
      {
        id: 'enemy-losses',
        topicId: 'armed-forces',
        position: 1,
        subject: ['втрати ворога', 'Генштаб'],
        emoji: '💀',
        text: [{ text: 'Втрати ворога за добу: ' }, { text: '1230', kind: 'number' }, { text: ' осіб' }],
        link: 'https://example.com/news/b',
        label: 'Мілітарний'
      }
    ])
    expect(search.asked).toEqual([
      {
        query: 'Генштаб втрати ворога за добу',
        window: { from: new Date('2026-12-03T22:30:00Z'), to: AT },
        terms: ['втрати ворога', 'Генштаб'],
        sourceIds: ['google-news']
      }
    ])
    expect(model.requests).toHaveLength(1)
    const input = JSON.parse(String(model.requests[0]?.input)) as Record<string, unknown>
    expect(input).toEqual({
      description: aSearchFixedItem().description,
      fields: [{ name: 'personnel', description: 'the enemy’s losses in personnel over the last day', type: 'number' }],
      results: [
        { ref: 'r1', title: 'Генштаб: втрати ворога', outlet: 'Укрінформ', text: 'Ворог втратив 1 230 осіб за добу.' },
        { ref: 'r2', title: 'Втрати ворога за добу', outlet: 'Мілітарний', text: 'За добу — 1230 осіб.' }
      ]
    })
    expect(String(model.requests[0]?.input)).not.toContain('https://')
    expect(fill.searchesOn(new Date())).toBe(1)
  })

  it.each([
    ['no result gives it', { answer: { ref: null, values: { personnel: null } } }, 'no result of the search gives it'],
    [
      'the chosen result lacks a field',
      { answer: { ref: 'r1', values: { personnel: null } } },
      '{personnel}: nothing is not a number'
    ],
    [
      'a field is out of its range',
      { answer: { ref: 'r1', values: { personnel: '123000' } } },
      '{personnel}: 123000 is out of its range 0–10000'
    ],
    [
      'a field is of a wrong type',
      { answer: { ref: 'r1', values: { personnel: '1 230' } } },
      '{personnel}: "1 230" is not a number'
    ],
    [
      'the model gives no usable answer',
      { failure: new LanguageModelFailed('the answer does not follow the schema') },
      'the answer does not follow the schema'
    ]
  ])('leaves the item out when %s', async (_case, reply, reason) => {
    const { fill, warnings } = setUp(results, reply)

    const { filled, failed } = await fill.fill(AT, new FakeSearch(results))

    expect(filled).toEqual([])
    expect(failed).toEqual([{ itemId: 'enemy-losses', reason: expect.stringContaining(reason) as string }])
    expect(warnings).toHaveLength(1)
  })

  it('leaves the item out, asking no model, when the search fails or finds nothing', async () => {
    const failing = setUp(new SearchFailed('every enabled source failed: tavily: down'))
    expect((await failing.fill.fill(AT, failing.search)).failed).toEqual([
      { itemId: 'enemy-losses', reason: 'every enabled source failed: tavily: down' }
    ])
    const empty = setUp([])
    expect((await empty.fill.fill(AT, empty.search)).failed).toEqual([
      { itemId: 'enemy-losses', reason: 'the search found nothing' }
    ])
    expect([...failing.model.requests, ...empty.model.requests]).toEqual([])
  })

  it('lets the model read at most 20 results, each text cut', async () => {
    const many = Array.from({ length: 25 }, (_none, index) => aCandidate(String(index), { summary: 'x'.repeat(1000) }))
    const { fill, model, search } = setUp(many, { answer: { ref: null, values: { personnel: null } } })

    await fill.fill(AT, search)

    const input = JSON.parse(String(model.requests[0]?.input)) as { results: { text: string }[] }
    expect(input.results).toHaveLength(20)
    expect(input.results[0]?.text).toHaveLength(600)
  })
})

describe('the days a fixed item is filled on (task 8.9)', () => {
  const workdays = ['mon', 'tue', 'wed', 'thu', 'fri'] as const
  const items = [anApiFixedItem(undefined, { weekdays: workdays })]

  it.each([
    ['a Friday', '2026-12-04T10:00:00Z', 1],
    ['a Saturday', '2026-12-05T10:00:00Z', 0],
    ['a Sunday', '2026-12-06T10:00:00Z', 0],
    ['23:30 UTC on a Sunday, which is Monday in Kyiv', '2026-12-06T23:30:00Z', 1]
  ])('fills the item of Monday to Friday on %s', async (_day, at, filled) => {
    const asked: string[] = []
    const api = {
      fetchJson: (request: JsonApiRequest): Promise<unknown> => {
        asked.push(request.url)
        return Promise.resolve(RATES[request.url.includes('USD') ? 'valcode=USD' : 'valcode=EUR'])
      }
    }
    const { fill, warnings } = fillerOf(api, items)

    const outcome = await fill.fill(new Date(at), NO_SEARCH)

    expect(outcome.filled).toHaveLength(filled)
    expect(outcome.failed).toEqual([])
    expect(asked.length > 0).toBe(filled === 1)
    expect(warnings).toEqual([])
  })

  it('searches and counts a search item only on its days, and one with no days every day', async () => {
    const saturday = new Date('2026-12-05T10:00:00Z')
    const friday = new Date('2026-12-04T10:00:00Z')
    const fill = new FillFixedItems({
      items: [aSearchFixedItem({ weekdays: ['fri'] })],
      api: { fetchJson: () => Promise.reject(new Error('not asked')) },
      model: new FakeLanguageModel(),
      log: { warn: () => undefined }
    })

    expect(await fill.fill(saturday, NO_SEARCH)).toEqual({ filled: [], failed: [] })
    expect([fill.searchesOn(saturday), fill.searchesOn(friday)]).toEqual([0, 1])
    const everyDay = fillerOf({ fetchJson: () => Promise.resolve([]) }, [anApiFixedItem()])
    expect((await everyDay.fill.fill(saturday, NO_SEARCH)).failed).toHaveLength(1)
  })
})
