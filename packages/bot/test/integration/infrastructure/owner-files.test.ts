import { resolve } from 'node:path'

import { loadOwnerFiles, readTextFrom } from '../../../src/infrastructure/owner-files/load-owner-files'
import { OwnerFileError } from '../../../src/infrastructure/owner-files/owner-file-error'
import { validEnvironment } from '../../support/valid-environment'

const PACKAGE_ROOT = resolve(__dirname, '../../..')
const files = {
  searchCriteria: validEnvironment['SEARCH_CRITERIA_FILE'] ?? '',
  topics: validEnvironment['TOPICS_FILE'] ?? '',
  postTemplate: validEnvironment['POST_TEMPLATE_FILE'] ?? '',
  languageRules: validEnvironment['LANGUAGE_RULES_FILE'] ?? ''
}

// The committed files of the first version (packages/bot/config/), read from disk by the paths of the example environment
describe('the owner-edited files of the first version', () => {
  const loaded = loadOwnerFiles(files, readTextFrom(PACKAGE_ROOT))

  it('list the eight topics in order, the local one in two parts', () => {
    expect(loaded.topics.map((topic) => topic.name)).toEqual([
      'Економіка, фінанси та світ',
      'ЗСУ, озброєння та міжнародна допомога',
      'Мобілізація та військовий облік',
      'Держпослуги та закони',
      'Інфраструктура та транспорт (загальнодержавні)',
      'Енергетика та побут',
      'Культура, спорт, IT',
      'Локальні (Київ, Харків, Дніпро, Львів, Одеса, Кривий Ріг та інші великі міста — лише глобальні зміни)'
    ])
    expect(loaded.topics.at(-1)?.parts.map((part) => part.name)).toEqual(['Міста та влада', 'Системні зміни'])
  })

  it('exclude the three groups of words, and keep ППО out of them', () => {
    expect(loaded.criteria.exclude).toHaveLength(3)
    expect(loaded.criteria.exclude.flatMap((group) => group.words)).not.toContain('ППО')
    expect(loaded.criteria.include.find((topic) => topic.topicId === 'armed-forces')?.words).toContain(
      'ППО (як система або постачання)'
    )
  })

  it('give the post a header with its date and items linked by their title', () => {
    expect(loaded.template.header.text).toContain('{date}')
    expect(loaded.template.item.linked).toBe('title')
  })

  it('forbid the four letters Ukrainian does not use, and tell the model that Latin names are fine', () => {
    expect(loaded.languageRules.nonUkrainianLetters).toEqual(['ё', 'ы', 'э', 'ъ'])
    expect(loaded.languageRules.notes.join(' ')).toContain('NATO')
  })

  it('name a file that is not there', () => {
    expect(() => loadOwnerFiles({ ...files, topics: 'config/missing.json' }, readTextFrom(PACKAGE_ROOT))).toThrow(
      new OwnerFileError('config/missing.json', '', 'cannot be read (ENOENT)')
    )
  })
})
