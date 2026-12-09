import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { FillFixedItems } from '../../../src/application/fixed-items/fill-fixed-items'
import { loadOwnerFiles, readTextFrom } from '../../../src/infrastructure/owner-files/load-owner-files'
import { HttpJsonApi } from '../../../src/infrastructure/http/http-json-api'
import { FakeLanguageModel } from '../../support/fakes/fake-language-model'
import { NbuStub } from '../../support/stubs/nbu-stub'
import { validEnvironment } from '../../support/valid-environment'

const PACKAGE_ROOT = resolve(__dirname, '../../..')
const NO_SEARCH = {
  search: (): never => {
    throw new Error('not asked')
  }
}

describe('the shipped NBU rates on the days of the week (task 8.9)', () => {
  const nbu = new NbuStub()

  beforeAll(() => nbu.start())
  afterEach(() => {
    nbu.clearRequests()
  })
  afterAll(() => nbu.stop())

  /** The shipped fixed items, their API's address pointed at the stub. */
  function filler(): FillFixedItems {
    const shipped = readFileSync(join(PACKAGE_ROOT, 'config/topics.json'), 'utf8').replaceAll(
      'https://bank.gov.ua/NBUStatService',
      `${nbu.url}/NBUStatService`
    )
    const read = readTextFrom(PACKAGE_ROOT)
    const topics = validEnvironment['TOPICS_FILE'] ?? ''
    const { fixedItems } = loadOwnerFiles(
      {
        searchCriteria: validEnvironment['SEARCH_CRITERIA_FILE'] ?? '',
        topics,
        postTemplate: validEnvironment['POST_TEMPLATE_FILE'] ?? '',
        languageRules: validEnvironment['LANGUAGE_RULES_FILE'] ?? '',
        sources: validEnvironment['SOURCES_FILE'] ?? ''
      },
      (path) => (path === topics ? shipped : read(path))
    )
    return new FillFixedItems({
      items: fixedItems,
      api: new HttpJsonApi(),
      model: new FakeLanguageModel(),
      log: { warn: () => undefined }
    })
  }

  it('does not ask the API on a Saturday, and asks it on a Friday', async () => {
    const fill = filler()

    expect(await fill.fill(new Date('2026-12-05T07:00:00Z'), NO_SEARCH)).toEqual({ filled: [], failed: [] })
    expect(nbu.requests).toEqual([])

    expect((await fill.fill(new Date('2026-12-04T07:00:00Z'), NO_SEARCH)).filled).toHaveLength(1)
    expect(nbu.requests).toHaveLength(2)
  })
})
