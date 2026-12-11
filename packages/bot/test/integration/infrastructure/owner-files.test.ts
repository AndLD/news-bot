import { resolve } from 'node:path'

import { searchQueriesOf } from '../../../src/domain/search-query'
import { FixedItemKind } from '../../../src/domain/fixed-item'
import { loadOwnerFiles, readTextFrom } from '../../../src/infrastructure/owner-files/load-owner-files'
import { OwnerFileError } from '../../../src/infrastructure/owner-files/owner-file-error'
import { validEnvironment } from '../../support/valid-environment'

const PACKAGE_ROOT = resolve(__dirname, '../../..')
const files = {
  searchCriteria: validEnvironment['SEARCH_CRITERIA_FILE'] ?? '',
  topics: validEnvironment['TOPICS_FILE'] ?? '',
  postTemplate: validEnvironment['POST_TEMPLATE_FILE'] ?? '',
  languageRules: validEnvironment['LANGUAGE_RULES_FILE'] ?? '',
  sources: validEnvironment['SOURCES_FILE'] ?? ''
}

// The committed files of the first version (packages/bot/config/), read from disk by the paths of the example environment
describe('the owner-edited files of the first version', () => {
  const loaded = loadOwnerFiles(files, readTextFrom(PACKAGE_ROOT))

  it('list the eight topics in order with the short names and icons of the draft, the local one with its note and in two parts', () => {
    expect(loaded.topics.map((topic) => `${topic.icon ?? ''} ${topic.name}`)).toEqual([
      '💰 Економіка, фінанси, ІТ та світ',
      '🛡 ЗСУ, озброєння та допомога',
      '🪖 Мобілізація та військовий облік',
      '⚖️ Держпослуги та закони',
      '🚆 Інфраструктура та транспорт',
      '⚡ Енергетика та побут',
      '🎭 Культура, спорт',
      '📍 Локальні'
    ])
    expect(loaded.topics.at(-1)?.note).toBe('великі міста, лише масштабні зміни')
    expect(loaded.topics.at(-1)?.parts.map((part) => part.name)).toEqual(['Міста та влада', 'Системні зміни'])
  })

  it('start the economy topic with the NBU’s rates of the dollar and the euro for the post’s date, from its public API (task 8.6)', () => {
    expect(loaded.fixedItems.map((item) => [item.topicId, item.id, item.position])).toEqual([
      ['economy', 'nbu-rates', 1]
    ])
    const [nbu] = loaded.fixedItems.filter((item) => item.kind === FixedItemKind.Api)
    expect(nbu?.label).toBe('НБУ')
    expect(nbu?.weekdays).toEqual(['mon', 'tue', 'wed', 'thu', 'fri'])
    expect(nbu?.requests.map((request) => request.url)).toEqual([
      'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=USD&date={date:yyyyMMdd}&json',
      'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&date={date:yyyyMMdd}&json'
    ])
    expect(nbu?.fields.map((field) => [field.name, field.request, field.path])).toEqual([
      ['USD', 'usd', '$[0].rate'],
      ['EUR', 'eur', '$[0].rate']
    ])
  })

  it('search IT with the economy, not with culture and sport, whose id stays, in 12 queries a run (I-19)', () => {
    const [economy, culture] = ['economy', 'culture-sport-it'].map((id) =>
      loaded.criteria.include.find((topic) => topic.topicId === id)
    )
    expect(economy?.words).toEqual(expect.arrayContaining(['IT', 'технології', 'стартап', 'Дія.City']))
    expect(economy?.queries).toContain('IT стартап технології Україна')
    expect(culture?.words).not.toContain('IT')
    expect(culture?.queries).toEqual(['український спорт чемпіонат', "українське кіно музика прем'єра"])
    expect(loaded.criteria.include.flatMap((topic) => topic.queries)).toHaveLength(12)
  })

  it('exclude the four groups of words, and keep ППО out of them', () => {
    expect(loaded.criteria.exclude).toHaveLength(4)
    expect(loaded.criteria.exclude.flatMap((group) => group.words)).not.toContain('ППО')
    expect(loaded.criteria.include.find((topic) => topic.topicId === 'armed-forces')?.words).toContain(
      'ППО (як система або постачання)'
    )
  })

  it('lay the post out as the owner draft: the date in capitals and the weekday, the source as the link, a spoiler and hashtags', () => {
    expect(loaded.template.header).toMatchObject({ style: 'bold', upperCase: true })
    expect(loaded.template.header.text).toContain('{date}')
    expect(loaded.template.subheader?.text).toBe('{weekday} · з {since} до {until}, новини, що стосуються кожного')
    expect(loaded.template.item).toMatchObject({ text: '{emoji} {title} ({time}) · {source}', linked: 'source' })
    expect(loaded.template.footer?.map((line) => line.style)).toEqual(['spoiler', 'plain'])
  })

  it('forbid the four letters Ukrainian does not use, and tell the model that Latin names are fine', () => {
    expect(loaded.languageRules.nonUkrainianLetters).toEqual(['ё', 'ы', 'э', 'ъ'])
    expect(loaded.languageRules.notes.join(' ')).toContain('NATO')
  })

  it('search Tavily in Ukrainian, every outlet, within its budget of 12 searches and 240 candidates a run, with Google News and the outlet feeds off, and the outlets of the runs found after 3 runs up to 30 (8.1, I-9, 8.2, 8.3, 8.5)', () => {
    expect(loaded.sources).toEqual({
      sources: [
        {
          id: 'tavily',
          kind: 'tavily',
          enabled: true,
          maxCandidates: 240,
          searchesPerRun: 12,
          domains: [],
          language: { code: 'uk', strict: true }
        },
        {
          id: 'google-news',
          kind: 'google-news-rss',
          enabled: false,
          maxCandidates: 240,
          searchesPerRun: 12,
          edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
          url: 'https://news.google.com/rss/search',
          requestSpacingMs: 2000
        },
        {
          id: 'rss',
          kind: 'rss',
          enabled: false,
          maxCandidates: 240,
          feeds: [
            { domain: 'pravda.com.ua', url: 'https://www.pravda.com.ua/rss/view_news/' },
            { domain: 'ukrinform.ua', url: 'https://www.ukrinform.ua/rss/block-lastnews' },
            { domain: 'sport.ua', url: 'https://sport.ua/uk/rss/all' },
            { domain: 'glavcom.ua', url: 'https://glavcom.ua/xml/rss.xml' },
            { domain: 'rbc.ua', url: 'https://www.rbc.ua/static/rss/all.ukr.rss.xml' },
            { domain: 'sud.ua', url: 'https://sud.ua/rss/rss_news_uk.xml' },
            { domain: 'tsn.ua', url: 'https://tsn.ua/rss/full.rss' },
            { domain: 'slovoidilo.ua', url: 'https://www.slovoidilo.ua/rss.xml' },
            { domain: 'rubryka.com', url: 'https://rubryka.com/feed/' }
          ]
        }
      ],
      blocked: [],
      outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, neverAdd: ['ukr.net'] }
    })
    expect(searchQueriesOf(loaded.criteria.include).length).toBeLessThanOrEqual(12)
  })

  it('give every topic short queries, none of them a list of words (I-9)', () => {
    for (const { queries } of loaded.criteria.include) {
      expect(queries.length).toBeGreaterThan(0)
      for (const query of queries) {
        expect(query).not.toContain(',')
        expect(query.split(' ').length).toBeLessThanOrEqual(8)
      }
    }
  })

  it('name a file that is not there', () => {
    expect(() => loadOwnerFiles({ ...files, topics: 'config/missing.json' }, readTextFrom(PACKAGE_ROOT))).toThrow(
      new OwnerFileError('config/missing.json', '', 'cannot be read (ENOENT)')
    )
  })

  it('end a post with kind words the model writes by a prompt, hidden as a spoiler, with the fixed words as the fallback (task 6.14)', () => {
    const [generated, hashtags] = loaded.template.footer ?? []
    expect(generated).toMatchObject({
      text: '💬 {generated}',
      style: 'spoiler',
      fallback: 'Бережіть себе і перевіряйте графіки свого обленерго',
      maxLength: 150
    })
    expect(generated?.prompt).toContain('підбадьорливих слів')
    expect(hashtags?.text).toBe('#дайджест #Україна')
  })
})
