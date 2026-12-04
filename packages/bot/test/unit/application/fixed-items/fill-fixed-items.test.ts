import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ApiRequestFailed } from '../../../../src/application/errors/api-request-failed'
import { FillFixedItems } from '../../../../src/application/fixed-items/fill-fixed-items'
import type { JsonApi, JsonApiRequest } from '../../../../src/application/ports/json-api'
import { type ApiFixedItemSettings, FieldType } from '../../../../src/domain/fixed-item'
import { aFilledFixedItem, anApiFixedItem } from '../../../support/builders/fixed-item'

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
    log: { warn: (fields) => warnings.push(fields) }
  })
  return { fill, warnings }
}

const RATES = { 'valcode=USD': saved('exchange-usd.json'), 'valcode=EUR': saved('exchange-eur.json') }

describe('the generic runner of the fixed items', () => {
  it('fills an item from its requests for the post’s date: the paths, the format, the highlights and the link', async () => {
    const api = new FakeApi(RATES)
    const { fill, warnings } = fillerOf(api)

    const result = await fill.fill(AT)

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

    const { filled } = await fill.fill(AT)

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

    const result = await fill.fill(AT)

    expect(result.failed).toEqual([{ itemId: 'nbu-rates', reason: 'the API answered with status 503' }])
    expect(result.filled.map((item) => item.id)).toEqual(['other'])
    expect(warnings).toEqual([{ fixedItem: 'nbu-rates', reason: 'the API answered with status 503' }])
  })

  it('leaves out an item whose answer has nothing at a field’s path, as the NBU answers a date it has no rates for', async () => {
    const { fill } = fillerOf(new FakeApi({ 'valcode=USD': [], 'valcode=EUR': saved('exchange-eur.json') }))

    expect((await fill.fill(AT)).failed).toEqual([
      { itemId: 'nbu-rates', reason: 'the answer of "usd" has nothing at $[0].rate for {USD}' }
    ])
  })

  it('leaves out an item with a field that fails its check', async () => {
    const { fill } = fillerOf(
      new FakeApi({ 'valcode=USD': [{ rate: 4521 }], 'valcode=EUR': saved('exchange-eur.json') })
    )

    expect((await fill.fill(AT)).failed).toEqual([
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
    ]).fill.fill(AT)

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

    await expect(fill.fill(AT)).rejects.toThrow('a bug')
  })
})
