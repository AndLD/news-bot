import { join } from 'node:path'

import { FillFixedItems } from '../../src/application/fixed-items/fill-fixed-items'
import { HttpJsonApi } from '../../src/infrastructure/http/http-json-api'
import { loadOwnerFiles, readTextFrom } from '../../src/infrastructure/owner-files/load-owner-files'
import { validEnvironment } from '../support/valid-environment'

// The fixed items of the shipped topics file as their APIs answer now (task 8.6): run by hand with `npm run test:manual -w packages/bot`.
// Each item is filled for today's post; the filled texts are printed for the reader to judge against the API's own page.
describe('the fixed items of the topics file, live', () => {
  it('fills every item for today', async () => {
    const files = loadOwnerFiles(
      {
        searchCriteria: validEnvironment['SEARCH_CRITERIA_FILE'] ?? '',
        topics: validEnvironment['TOPICS_FILE'] ?? '',
        postTemplate: validEnvironment['POST_TEMPLATE_FILE'] ?? '',
        languageRules: validEnvironment['LANGUAGE_RULES_FILE'] ?? '',
        sources: validEnvironment['SOURCES_FILE'] ?? ''
      },
      readTextFrom(join(__dirname, '..', '..'))
    )
    const failed: string[] = []
    const fill = new FillFixedItems({
      items: files.fixedItems,
      api: new HttpJsonApi(),
      model: { generateStructured: () => Promise.reject(new Error('the manual test fills no item from a search')) },
      log: { warn: (fields) => failed.push(JSON.stringify(fields)) }
    })

    const result = await fill.fill(new Date(), {
      search: () => Promise.reject(new Error('the manual test fills no item from a search'))
    })

    process.stdout.write(
      `${result.filled.map((item) => `${item.id}: ${item.text.map((piece) => piece.text).join('')} · ${item.label} ${item.link}`).join('\n')}\n`
    )
    expect(failed).toEqual([])
    expect(result.filled.map((item) => item.id)).toEqual(files.fixedItems.map((item) => item.id))
  })
})
