import { MediaKind } from '../../../../src/domain/media-kind'
import { SourceKind } from '../../../../src/domain/news-source'
import { generatedLineOf, type PostTemplate } from '../../../../src/domain/post-template'
import { TextStyle } from '../../../../src/domain/text-style'
import { loadOwnerFiles, type ReadText } from '../../../../src/infrastructure/owner-files/load-owner-files'
import { OwnerFileError } from '../../../../src/infrastructure/owner-files/owner-file-error'

const files = {
  searchCriteria: 'criteria.json',
  topics: 'topics.json',
  postTemplate: 'template.json',
  languageRules: 'rules.json',
  sources: 'sources.json'
}

const valid: Record<string, unknown> = {
  'topics.json': {
    topics: [
      { id: 'economy', name: 'Економіка' },
      { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста та влада' }] }
    ]
  },
  'criteria.json': {
    scope: 'Україна',
    include: [
      { topicId: 'economy', words: ['НБУ'], queries: ['курс гривні НБУ'] },
      { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['Київрада рішення'] }
    ],
    exclude: [{ group: 'Обстріли', words: ['обстріл'] }]
  },
  'rules.json': { nonUkrainianLetters: ['ё', 'ы'], notes: ['Latin names are fine.'] },
  'sources.json': {
    sources: [{ id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12 }],
    blocked: ['example.org']
  },
  'template.json': {
    header: { text: 'Новини за {date}', style: 'bold' },
    topic: { text: '{name}', style: 'bold' },
    topicPart: { text: '{name}', style: 'italic' },
    item: { text: '• {title} ({source})', style: 'plain', linked: 'title' },
    media: { kind: 'photo', url: 'https://example.com/cover.jpg' }
  }
}

/** A reader of the files above, with `changes` laid over them: a string is the raw text of a file. */
function reader(changes: Record<string, unknown> = {}): ReadText {
  const contents = { ...valid, ...changes }
  return (file) => {
    const content = contents[file]
    if (content === undefined) {
      throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' })
    }
    return typeof content === 'string' ? content : JSON.stringify(content)
  }
}

function failure(changes: Record<string, unknown>): OwnerFileError {
  try {
    loadOwnerFiles(files, reader(changes))
  } catch (error) {
    if (error instanceof OwnerFileError) {
      return error
    }
    throw error
  }
  throw new Error('the files loaded')
}

const template = valid['template.json'] as Record<string, unknown>
const generatedLine = {
  text: '💬 {generated}',
  style: 'spoiler',
  prompt: 'Напиши добрі слова.',
  fallback: 'Бережіть себе'
}

describe('loadOwnerFiles', () => {
  it('loads the five files, with the parts of a topic defaulting to none', () => {
    const loaded = loadOwnerFiles(files, reader())
    expect(loaded.topics.map((topic) => [topic.id, topic.parts.length])).toEqual([
      ['economy', 0],
      ['local', 1]
    ])
    expect(loaded.criteria.exclude[0]?.words).toEqual(['обстріл'])
    expect(loaded.template.header.style).toBe(TextStyle.Bold)
    expect(loaded.template.media?.kind).toBe(MediaKind.Photo)
    expect(loaded.template.footer).toEqual([])
    expect(loaded.languageRules).toEqual({ nonUkrainianLetters: ['ё', 'ы'], notes: ['Latin names are fine.'] })
    expect(loaded.sources).toEqual({
      sources: [{ id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12, domains: [] }],
      blocked: ['example.org'],
      outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, neverAdd: [] }
    })
  })

  it("loads Tavily's outlets and language, the language preferred unless it is strict (issue I-9)", () => {
    const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12 }
    const loaded = loadOwnerFiles(
      files,
      reader({
        'sources.json': {
          sources: [
            { ...tavily, domains: ['pravda.com.ua', 'suspilne.media'], language: { code: 'uk', strict: true } },
            { ...tavily, id: 'second', language: { code: 'uk' } }
          ]
        }
      })
    )
    expect(
      loaded.sources.sources.map((source) =>
        source.kind === SourceKind.Tavily ? { domains: source.domains, language: source.language } : {}
      )
    ).toEqual([
      { domains: ['pravda.com.ua', 'suspilne.media'], language: { code: 'uk', strict: true } },
      { domains: [], language: { code: 'uk', strict: false } }
    ])
  })

  it("loads Google News' RSS feed with its edition, at Google's address unless the file names another (task 8.2)", () => {
    const googleNews = {
      id: 'google-news',
      kind: 'google-news-rss',
      enabled: false,
      maxCandidates: 240,
      searchesPerRun: 12,
      edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' }
    }
    const loaded = loadOwnerFiles(
      files,
      reader({
        'sources.json': { sources: [googleNews, { ...googleNews, id: 'stub', url: 'http://127.0.0.1:4100/rss' }] }
      })
    )
    expect(loaded.sources.sources).toEqual([
      { ...googleNews, url: 'https://news.google.com/rss/search', requestSpacingMs: 2000 },
      { ...googleNews, id: 'stub', url: 'http://127.0.0.1:4100/rss', requestSpacingMs: 2000 }
    ])
  })

  it("loads the outlets' feeds with each outlet's domain and feed, and none when the file lists none (task 8.3)", () => {
    const rss = { id: 'rss', kind: 'rss', enabled: true, maxCandidates: 240 }
    const feeds = [
      { domain: 'pravda.com.ua', url: 'https://www.pravda.com.ua/rss/view_news/' },
      { domain: 'media.example.ua', url: 'http://127.0.0.1:4100/atom.xml' }
    ]
    const loaded = loadOwnerFiles(
      files,
      reader({
        'sources.json': {
          sources: [
            { ...rss, feeds },
            { ...rss, id: 'none' }
          ]
        }
      })
    )
    expect(loaded.sources.sources).toEqual([
      { ...rss, feeds },
      { ...rss, id: 'none', feeds: [] }
    ])
  })

  it('lets the blocked domains of the sources be left out', () => {
    const loaded = loadOwnerFiles(files, reader({ 'sources.json': { sources: [] } }))
    expect(loaded.sources).toEqual({
      sources: [],
      blocked: [],
      outlets: { minKeptRuns: 3, maxAdded: 30, findFeeds: true, neverAdd: [] }
    })
  })

  it('loads the settings of the outlets the runs find, each defaulting when left out (task 8.5)', () => {
    const loaded = loadOwnerFiles(
      files,
      reader({ 'sources.json': { sources: [], outlets: { minKeptRuns: 2, findFeeds: false, neverAdd: ['ukr.net'] } } })
    )
    expect(loaded.sources.outlets).toEqual({ minKeptRuns: 2, maxAdded: 30, findFeeds: false, neverAdd: ['ukr.net'] })
  })

  const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12 }
  const googleNews = {
    id: 'google-news',
    kind: 'google-news-rss',
    enabled: true,
    maxCandidates: 240,
    searchesPerRun: 12,
    edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' }
  }
  const rss = { id: 'rss', kind: 'rss', enabled: true, maxCandidates: 240 }
  it.each([
    ['an unknown kind', { sources: [{ ...tavily, kind: 'bing' }] }, 'sources.0.kind', ''],
    ['a repeated id', { sources: [tavily, { ...tavily, enabled: false }] }, 'sources.1.id', 'repeats the id "tavily"'],
    ['an id in capitals', { sources: [{ ...tavily, id: 'Tavily' }] }, 'sources.0.id', 'lower-case'],
    ['no budget of searches', { sources: [{ ...tavily, searchesPerRun: undefined }] }, 'sources.0.searchesPerRun', ''],
    [
      'a cap of no candidates',
      { sources: [{ ...tavily, maxCandidates: 0 }] },
      'sources.0.maxCandidates',
      'more than 0'
    ],
    ['a cap that is not whole', { sources: [{ ...tavily, maxCandidates: 1.5 }] }, 'sources.0.maxCandidates', 'whole'],
    ['a blocked link', { sources: [], blocked: ['https://example.org/'] }, 'blocked.0', 'domain in lower case'],
    ['a misspelt field', { sources: [{ ...tavily, enable: true }] }, 'sources.0', 'enable'],
    [
      'an outlet with its scheme',
      { sources: [{ ...tavily, domains: ['https://pravda.com.ua'] }] },
      'sources.0.domains.0',
      'domain'
    ],
    [
      'an outlet twice',
      { sources: [{ ...tavily, domains: ['pravda.com.ua', 'pravda.com.ua'] }] },
      'sources.0.domains.1',
      'repeats the domain "pravda.com.ua"'
    ],
    [
      'a language by its name',
      { sources: [{ ...tavily, language: { code: 'ukrainian' } }] },
      'sources.0.language.code',
      'two lower-case letters'
    ],
    [
      'a language with no code',
      { sources: [{ ...tavily, language: { strict: true } }] },
      'sources.0.language.code',
      ''
    ],
    [
      'an edition of Google News with a country in lower case',
      { sources: [{ ...googleNews, edition: { hl: 'uk', gl: 'ua', ceid: 'UA:uk' } }] },
      'sources.0.edition.gl',
      'two capital letters'
    ],
    ['Google News with no edition', { sources: [{ ...googleNews, edition: undefined }] }, 'sources.0.edition', ''],
    [
      'Google News at an address that is not a web one',
      { sources: [{ ...googleNews, url: 'ftp://news.google.com/rss' }] },
      'sources.0.url',
      ''
    ],
    [
      'a spacing below 0',
      { sources: [{ ...googleNews, requestSpacingMs: -1 }] },
      'sources.0.requestSpacingMs',
      'not be below 0'
    ],
    ['Tavily settings on Google News', { sources: [{ ...googleNews, domains: [] }] }, 'sources.0', 'domains'],
    ['no run to keep an outlet in', { sources: [], outlets: { minKeptRuns: 0 } }, 'outlets.minKeptRuns', 'more than 0'],
    ['a cap of outlets below 0', { sources: [], outlets: { maxAdded: -1 } }, 'outlets.maxAdded', 'not be below 0'],
    ['a misspelt setting of the outlets', { sources: [], outlets: { minRuns: 3 } }, 'outlets', 'minRuns'],
    ['a budget of searches on the feeds', { sources: [{ ...rss, searchesPerRun: 12 }] }, 'sources.0', 'searchesPerRun'],
    [
      'a feed named by its address',
      { sources: [{ ...rss, feeds: [{ domain: 'https://pravda.com.ua', url: 'https://pravda.com.ua/rss' }] }] },
      'sources.0.feeds.0.domain',
      'domain'
    ],
    [
      'a feed at an address that is not a web one',
      { sources: [{ ...rss, feeds: [{ domain: 'pravda.com.ua', url: 'ftp://pravda.com.ua/rss' }] }] },
      'sources.0.feeds.0.url',
      ''
    ],
    [
      'an outlet with two feeds',
      {
        sources: [
          {
            ...rss,
            feeds: [
              { domain: 'pravda.com.ua', url: 'https://pravda.com.ua/rss' },
              { domain: 'pravda.com.ua', url: 'https://pravda.com.ua/atom' }
            ]
          }
        ]
      },
      'sources.0.feeds.1',
      'repeats the domain "pravda.com.ua"'
    ]
  ])('names the field of %s in the sources', (_case, content, field, problem) => {
    const error = failure({ 'sources.json': content })
    expect(error).toMatchObject({ file: 'sources.json', field })
    expect(error.message).toContain(problem)
  })

  it('lets the notes of the language rules be left out', () => {
    const loaded = loadOwnerFiles(files, reader({ 'rules.json': { nonUkrainianLetters: ['ъ'] } }))
    expect(loaded.languageRules.notes).toEqual([])
  })

  it.each([
    ['no letters', { nonUkrainianLetters: [] }, 'nonUkrainianLetters', 'at least one letter'],
    ['a word for a letter', { nonUkrainianLetters: ['ыо'] }, 'nonUkrainianLetters.0', 'one letter'],
    ['an empty note', { nonUkrainianLetters: ['ы'], notes: [' '] }, 'notes.0', 'must not be empty'],
    ['a misspelt field', { nonUkrainianLetters: ['ы'], note: [] }, '', 'note']
  ])('names the field of %s in the language rules', (_case, content, field, problem) => {
    const error = failure({ 'rules.json': content })
    expect(error).toMatchObject({ file: 'rules.json', field })
    expect(error.message).toContain(problem)
  })

  it('names a language rules file that is missing', () => {
    expect(failure({ 'rules.json': undefined }).message).toBe('rules.json: cannot be read (ENOENT)')
  })

  it('names a file that cannot be read', () => {
    expect(failure({ 'template.json': undefined }).message).toBe('template.json: cannot be read (ENOENT)')
  })

  it('names a file that is not JSON', () => {
    const error = failure({ 'topics.json': '{ "topics": [' })
    expect(error).toMatchObject({ file: 'topics.json', field: '' })
    expect(error.message).toMatch(/^topics\.json: is not valid JSON/)
  })

  it.each([
    ['an empty topic list', { topics: [] }, 'topics', 'must hold at least one topic'],
    ['a topic with no name', { topics: [{ id: 'economy', name: ' ' }] }, 'topics.0.name', 'must not be empty'],
    [
      'a topic id that is not lower-case',
      { topics: [{ id: 'Economy', name: 'x' }] },
      'topics.0.id',
      'must be lower-case'
    ],
    ['a misspelt field', { topics: [{ id: 'economy', name: 'x', part: [] }] }, 'topics.0', 'part'],
    [
      'two topics with one id',
      {
        topics: [
          { id: 'economy', name: 'x' },
          { id: 'economy', name: 'y' }
        ]
      },
      'topics.1.id',
      'repeats the id "economy"'
    ],
    [
      'two parts with one id',
      {
        topics: [
          {
            id: 'local',
            name: 'x',
            parts: [
              { id: 'cities', name: 'a' },
              { id: 'cities', name: 'b' }
            ]
          }
        ]
      },
      'topics.0.parts.1.id',
      'repeats the id "cities"'
    ]
  ])('names the field of %s in the topic list', (_case, content, field, problem) => {
    const error = failure({ 'topics.json': content })
    expect(error).toMatchObject({ file: 'topics.json', field })
    expect(error.message).toContain(problem)
  })

  it.each([
    ['no scope', { scope: '', include: [{ topicId: 'economy', words: ['a'], queries: ['q'] }], exclude: [] }, 'scope'],
    [
      'a topic with no words',
      { scope: 'x', include: [{ topicId: 'economy', words: [], queries: ['q'] }], exclude: [] },
      'include.0.words'
    ],
    [
      'a topic with no queries',
      { scope: 'x', include: [{ topicId: 'economy', words: ['a'], queries: [] }], exclude: [] },
      'include.0.queries'
    ],
    [
      'a topic with its queries left out',
      { scope: 'x', include: [{ topicId: 'economy', words: ['a'] }], exclude: [] },
      'include.0.queries'
    ],
    [
      'a query longer than the search takes',
      { scope: 'x', include: [{ topicId: 'economy', words: ['a'], queries: ['я'.repeat(401)] }], exclude: [] },
      'include.0.queries.0'
    ],
    [
      'no excluding groups field',
      { scope: 'x', include: [{ topicId: 'economy', words: ['a'], queries: ['q'] }] },
      'exclude'
    ]
  ])('names the field of %s in the criteria', (_case, content, field) => {
    expect(failure({ 'criteria.json': content })).toMatchObject({ file: 'criteria.json', field })
  })

  it('names the criteria and the topic list when they disagree', () => {
    const criteria = valid['criteria.json'] as Record<string, unknown>
    const error = failure({
      'criteria.json': { ...criteria, include: [{ topicId: 'economy', words: ['НБУ'], queries: ['НБУ'] }] }
    })
    expect(error.message).toBe('criteria.json: include: the topic "local/cities" has no words to include (topics.json)')
  })

  it.each([
    ['an unknown style', { ...template, topic: { text: '{name}', style: 'strike' } }, 'topic.style', 'Invalid option'],
    [
      'a placeholder the line does not allow',
      { ...template, header: { text: '{title}', style: 'bold' } },
      'header.text',
      'has the placeholder {title}; this line allows {date}, {weekday}, {fromTime}, {fromDate}, {since}, {until}'
    ],
    [
      'the time of a news item in the header',
      { ...template, header: { text: '{time}', style: 'bold' } },
      'header.text',
      'has the placeholder {time}'
    ],
    [
      'the start of the window in the item line',
      { ...template, item: { text: '{title} {fromTime}', style: 'plain' } },
      'item.text',
      'has the placeholder {fromTime}'
    ],
    [
      'a footer with an unknown placeholder',
      {
        ...template,
        footer: [
          { text: '#дайджест', style: 'plain' },
          { text: '{dat}', style: 'spoiler' }
        ]
      },
      'footer.1.text',
      '{dat}'
    ],
    [
      'a generated line with no prompt',
      { ...template, footer: [{ text: '{generated}', style: 'spoiler', fallback: 'Бережіть себе' }] },
      'footer.0.prompt',
      'is needed by the {generated}'
    ],
    [
      'a prompt whose line does not show its text',
      { ...template, footer: [{ ...generatedLine, text: '💬' }] },
      'footer.0.text',
      'must hold {generated}'
    ],
    [
      'a prompt with no fallback',
      { ...template, footer: [{ ...generatedLine, fallback: undefined }] },
      'footer.0.fallback',
      'is needed by a line that has a prompt'
    ],
    [
      'a second generated line',
      { ...template, footer: [generatedLine, { text: '#дайджест', style: 'plain' }, generatedLine] },
      'footer.2.prompt',
      'at most one line with a prompt'
    ],
    ['an empty prompt', { ...template, footer: [{ ...generatedLine, prompt: ' ' }] }, 'footer.0.prompt', 'empty'],
    [
      'a prompt with an unknown placeholder (I-36)',
      { ...template, footer: [{ ...generatedLine, prompt: 'Новини з {since}, {partOfDay}.' }] },
      'footer.0.prompt',
      'has the placeholder {since}; a prompt allows {date}, {weekday}, {time}, {partOfDay}'
    ],
    [
      'a generated text of no length',
      { ...template, footer: [{ ...generatedLine, maxLength: 0 }] },
      'footer.0.maxLength',
      'must be more than 0'
    ],
    [
      'a generated text too long for a message',
      { ...template, footer: [{ ...generatedLine, maxLength: 1001 }] },
      'footer.0.maxLength',
      'must be at most 1000'
    ],
    [
      'a generated text outside the footer',
      { ...template, header: { text: '{generated}', style: 'bold' } },
      'header.text',
      'has the placeholder {generated}'
    ],
    ['a prompt outside the footer', { ...template, header: { ...generatedLine, text: 'x' } }, 'header', ''],
    ['a footer that is one line, not a list', { ...template, footer: { text: 'x', style: 'plain' } }, 'footer', ''],
    [
      'a topic note with the name of the topic',
      { ...template, topicNote: { text: '{name}', style: 'italic' } },
      'topicNote.text',
      'this line allows {note}'
    ],
    [
      'a summary label with a placeholder',
      { ...template, summary: { text: '{date}:', style: 'bold' } },
      'summary.text',
      'has the placeholder {date}; this line allows no placeholder'
    ],
    [
      'an empty emoji of the item',
      { ...template, item: { text: '{emoji} {title}', style: 'plain', emoji: ' ' } },
      'item.emoji',
      ''
    ],
    [
      'a capital letters switch that is not true or false',
      { ...template, header: { text: 'x', style: 'bold', upperCase: 'yes' } },
      'header.upperCase',
      ''
    ],
    [
      'a link to a placeholder the item lacks',
      { ...template, item: { text: '• {title}', style: 'plain', linked: 'source' } },
      'item.linked',
      'links {source}'
    ],
    ['a media kind of none', { ...template, media: { kind: 'audio', url: 'https://example.com/a' } }, 'media.kind', ''],
    ['media over plain HTTP', { ...template, media: { kind: 'photo', url: 'http://example.com/a' } }, 'media.url', ''],
    ['no item line', { ...template, item: undefined }, 'item', '']
  ])('names the field of %s in the template', (_case, content, field, problem) => {
    const error = failure({ 'template.json': content })
    expect(error).toMatchObject({ file: 'template.json', field })
    expect(error.message).toContain(problem)
  })

  it('loads the layout of the owner draft: the line under the header, the topic note, the item emoji, the footer lines, the icon and the note of a topic', () => {
    const draft = {
      ...template,
      header: { text: 'Головне за {date}', style: 'bold', upperCase: true },
      subheader: { text: '{weekday} · новини з {since} до {until}', style: 'italic' },
      topic: { text: '{icon} {name}', style: 'bold' },
      topicNote: { text: '· {note}', style: 'italic' },
      topicPart: { text: '{name}', style: 'underline' },
      item: { text: '{emoji} {title} ({time}) · {source}', style: 'plain', linked: 'source', emoji: '▪️' },
      footer: [
        { text: '💬 Бережіть себе', style: 'spoiler' },
        { text: '#дайджест', style: 'plain' }
      ]
    }
    const topicList = valid['topics.json'] as { topics: Record<string, unknown>[] }
    const loaded = loadOwnerFiles(
      files,
      reader({
        'template.json': draft,
        'topics.json': { topics: topicList.topics.map((topic) => ({ ...topic, icon: '💰', note: 'примітка' })) }
      })
    )
    expect(loaded.template).toMatchObject(draft)
    expect(loaded.topics[0]).toMatchObject({ icon: '💰', note: 'примітка' })
  })

  it('loads a generated line of the footer, whose text has at most 150 characters unless the line says otherwise (task 6.14)', () => {
    const load = (line: object): PostTemplate =>
      loadOwnerFiles(files, reader({ 'template.json': { ...template, footer: [line] } })).template
    expect(load(generatedLine).footer).toEqual([generatedLine])
    expect(generatedLineOf(load(generatedLine))).toEqual({ prompt: generatedLine.prompt, maxLength: 150 })
    expect(generatedLineOf(load({ ...generatedLine, maxLength: 80 }))).toMatchObject({ maxLength: 80 })
    expect(generatedLineOf(load({ text: '#дайджест', style: 'plain' }))).toBeUndefined()
  })

  it('loads a prompt with the placeholders of the moment of the post (I-36)', () => {
    const prompt = 'Сьогодні {weekday}, {date}, о {time}; пора доби: {partOfDay}.'
    const loaded = loadOwnerFiles(
      files,
      reader({ 'template.json': { ...template, footer: [{ ...generatedLine, prompt }] } })
    )

    expect(generatedLineOf(loaded.template)).toMatchObject({ prompt })
  })

  it('names the file alone when its content is not an object', () => {
    expect(failure({ 'template.json': [] })).toMatchObject({ file: 'template.json', field: '' })
  })
})

describe('loadOwnerFiles with the fixed items of a topic (task 8.6)', () => {
  const nbu = {
    kind: 'api',
    id: 'nbu-rates',
    text: 'НБУ: долар — {USD} грн',
    subject: ['курс долара'],
    link: 'https://bank.gov.ua/ua/markets/exchangerates?date={date:dd.MM.yyyy}',
    label: 'НБУ',
    requests: [{ url: 'https://bank.gov.ua/exchange?valcode=USD&date={date:yyyyMMdd}&json' }],
    fields: [{ name: 'USD', path: '$[0].rate', type: 'number' }]
  }
  const topicsWith = (...items: unknown[]): Record<string, unknown> => ({
    'topics.json': {
      topics: [
        { id: 'economy', name: 'Економіка', fixedItems: items },
        { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста та влада' }] }
      ]
    }
  })

  it('loads an item apart from its topic, with its topic’s id and its defaults', () => {
    const loaded = loadOwnerFiles(files, reader(topicsWith(nbu)))

    expect(loaded.topics[0]).toEqual({ id: 'economy', name: 'Економіка', parts: [] })
    expect(loaded.fixedItems).toEqual([
      {
        ...nbu,
        topicId: 'economy',
        position: 1,
        timeoutMs: 10_000,
        retries: 2,
        requests: [{ ...nbu.requests[0], id: 'main', method: 'GET', query: {} }],
        fields: [{ ...nbu.fields[0], request: 'main', decimalComma: false }]
      }
    ])
  })

  it('loads none when no topic has any, and a text and a date field with their defaults', () => {
    expect(loadOwnerFiles(files, reader()).fixedItems).toEqual([])
    const item = {
      ...nbu,
      text: '{note} {day}',
      fields: [
        { name: 'note', path: '$.note', type: 'text', maxLength: 20, highlight: 'date' },
        { name: 'day', path: '$.day', type: 'date' }
      ]
    }
    expect(loadOwnerFiles(files, reader(topicsWith(item))).fixedItems[0]?.fields).toEqual([
      { name: 'note', path: '$.note', type: 'text', maxLength: 20, highlight: 'date', request: 'main' },
      { name: 'day', path: '$.day', type: 'date', format: 'dd.MM.yyyy', request: 'main' }
    ])
  })

  const two = [
    { id: 'usd', url: 'https://bank.gov.ua/exchange?valcode=USD' },
    { id: 'eur', url: 'https://bank.gov.ua/exchange?valcode=EUR' }
  ]
  it.each([
    ['an address that is not HTTPS', { requests: [{ url: 'http://bank.gov.ua/x' }] }, 'requests.0.url', 'HTTPS'],
    ['a link that is not HTTPS', { link: 'ftp://bank.gov.ua/' }, 'link', 'HTTPS'],
    ['a variable that is not a date', { link: 'https://bank.gov.ua/{today}' }, 'link', 'has {today}'],
    [
      'a date with no token',
      { requests: [{ url: 'https://bank.gov.ua/?d={date:hh}' }] },
      'requests.0.url',
      '{date:hh}'
    ],
    [
      'a query with a bad variable',
      { requests: [{ url: 'https://a.ua/', query: { d: '{x}' } }] },
      'requests.0.query.d',
      '{x}'
    ],
    ['a path outside the subset', { fields: [{ ...nbu.fields[0], path: '$..rate' }] }, 'fields.0.path', 'JSON path'],
    ['a field the text lacks', { fields: [{ ...nbu.fields[0], name: 'EUR' }] }, 'fields.0.name', 'is not {EUR}'],
    ['a field the item lacks', { text: '{USD} {EUR}' }, 'text', 'has {EUR}'],
    ['a field twice', { text: '{USD}', fields: [nbu.fields[0], nbu.fields[0]] }, 'fields.1.name', 'repeats'],
    [
      'a request twice',
      { requests: [two[0], two[0]], fields: [{ ...nbu.fields[0], request: 'usd' }] },
      'requests.1.id',
      'repeats'
    ],
    ['no request named among several', { requests: two }, 'fields.0.request', 'several'],
    ['an unknown request', { fields: [{ ...nbu.fields[0], request: 'eur' }] }, 'fields.0.request', 'not a request'],
    ['a range upside down', { fields: [{ ...nbu.fields[0], min: 10, max: 1 }] }, 'fields.0.min', 'above max'],
    ['decimals of a text', { fields: [{ ...nbu.fields[0], type: 'text', decimals: 2 }] }, 'fields.0', 'decimals'],
    ['an unknown type', { fields: [{ ...nbu.fields[0], type: 'money' }] }, 'fields.0.type', ''],
    [
      'a date format of no token',
      { fields: [{ ...nbu.fields[0], type: 'date', format: 'hh' }] },
      'fields.0.format',
      'yyyy'
    ],
    ['an unknown highlight', { fields: [{ ...nbu.fields[0], highlight: 'bold' }] }, 'fields.0.highlight', ''],
    ['no subject', { subject: [] }, 'subject', 'at least one'],
    ['a position of 0', { position: 0 }, 'position', '1 or more'],
    ['a timeout too long', { timeoutMs: 120_000 }, 'timeoutMs', 'at most 60000'],
    ['too many retries', { retries: 9 }, 'retries', 'at most 5'],
    ['a misspelt field', { labell: 'НБУ' }, '', 'labell'],
    ['an unknown day', { weekdays: ['mon', 'monday'] }, 'weekdays.1', 'must be one of mon, tue'],
    ['a day twice', { weekdays: ['mon', 'mon'] }, 'weekdays', 'repeats a day'],
    ['no day', { weekdays: [] }, 'weekdays', 'at least one day']
  ])('names the field of %s', (_case, change, field, problem) => {
    const error = failure(topicsWith({ ...nbu, ...change }))
    expect(error.field).toBe(['topics', '0', 'fixedItems', '0', field].filter((part) => part !== '').join('.'))
    expect(error.message).toContain(problem)
  })

  it('refuses an item on a topic shown in parts, and an id that two items share', () => {
    const inParts = failure({
      'topics.json': {
        topics: [
          { id: 'economy', name: 'Економіка' },
          { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста' }], fixedItems: [nbu] }
        ]
      }
    })
    expect(inParts).toMatchObject({
      field: 'topics.1.fixedItems',
      message: expect.stringContaining('in parts') as string
    })

    const repeated = failure({
      'topics.json': {
        topics: [
          { id: 'economy', name: 'Економіка', fixedItems: [nbu] },
          { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста' }] },
          { id: 'energy', name: 'Енергетика', fixedItems: [nbu] }
        ]
      }
    })
    expect(repeated).toMatchObject({ field: 'topics.2.fixedItems.0.id' })
  })
})

describe('loadOwnerFiles with a fixed item filled from a search (task 8.7)', () => {
  const fuel = {
    kind: 'search',
    id: 'fuel-prices',
    text: 'Пальне: А-95 — {A95} грн',
    subject: ['ціни на пальне'],
    query: 'ціни на бензин сьогодні',
    description: 'the average price of fuel in Ukraine today',
    fields: [{ name: 'A95', type: 'number', description: 'the price of a litre of A-95 in hryvnias' }]
  }
  const topicsWith = (...items: unknown[]): Record<string, unknown> => ({
    'topics.json': {
      topics: [
        { id: 'economy', name: 'Економіка', fixedItems: items },
        { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста та влада' }] }
      ]
    }
  })

  it('loads an item with its topic’s id and its defaults: every source, the last 24 hours', () => {
    expect(loadOwnerFiles(files, reader(topicsWith(fuel))).fixedItems).toEqual([
      {
        ...fuel,
        topicId: 'economy',
        position: 1,
        sources: [],
        lookBackHours: 24,
        fields: [{ ...fuel.fields[0], decimalComma: false }]
      }
    ])
    expect(loadOwnerFiles(files, reader(topicsWith({ ...fuel, sources: ['tavily'] }))).fixedItems[0]).toMatchObject({
      sources: ['tavily']
    })
  })

  it.each([
    ['a source the sources file lacks', { sources: ['tavily', 'bing'] }, 'sources.1', '"bing"'],
    ['a field with no description', { fields: [{ name: 'A95', type: 'number' }] }, 'fields.0.description', ''],
    ['a field the item lacks', { text: '{A95} {DT}' }, 'text', 'has {DT}'],
    ['a look-back too long', { lookBackHours: 200 }, 'lookBackHours', 'at most 168'],
    ['a query too long', { query: 'ціна '.repeat(100) }, 'query', 'at most'],
    ['a request of an API', { requests: [{ url: 'https://a.ua/' }] }, '', 'requests'],
    ['an unknown kind', { kind: 'feed' }, 'kind', '']
  ])('names the field of %s', (_case, change, field, problem) => {
    const error = failure(topicsWith({ ...fuel, ...change }))
    expect(error.field).toBe(['topics', '0', 'fixedItems', '0', field].filter((part) => part !== '').join('.'))
    expect(error.message).toContain(problem)
  })
})
