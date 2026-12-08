import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { HomepageFeedFinder } from '../../../../src/infrastructure/rss/homepage-feed-finder'

const UKRAINIAN = ['НБУ зберіг облікову ставку', 'Уряд змінив перелік підстав', 'У Києві відкрили міст']
const RUSSIAN = ['Сделка на миллиард: клуб может сменить владельца', 'Объявлены судьи матча', 'Итоги дня']
const REFUSED = 403

/** An RSS feed of `count` items whose titles repeat those given. */
function aFeed(titles: readonly string[], count: number = titles.length): string {
  const items = Array.from({ length: count }, (_, index) => titles[index % titles.length] ?? '')
  return `<?xml version="1.0"?><rss version="2.0"><channel>${items.map((title) => `<item><title>${title}</title></item>`).join('')}</channel></rss>`
}

/** The saved excerpt of an outlet's homepage: only the tags the search reads. */
function savedPage(domain: string): string {
  return readFileSync(join(__dirname, '..', '..', '..', 'fixtures', 'rss', 'outlets', `${domain}.html`), 'utf8')
}

/** A site by address: a text is answered 200, a number is the status answered, and any other address is not found. */
type Site = Readonly<Record<string, string | number>>

describe('HomepageFeedFinder on the outlets of I-20', () => {
  const finder = new HomepageFeedFinder({ rules: { nonUkrainianLetters: ['ы', 'э', 'ъ', 'ё'], notes: [] } })
  let asked: string[]

  const serve = (site: Site): void => {
    jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const address = input as string
      asked.push(address)
      const answer = site[address] ?? 404
      return Promise.resolve(
        typeof answer === 'number' ? new Response('', { status: answer }) : new Response(answer, { status: 200 })
      )
    })
  }

  beforeEach(() => {
    asked = []
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('suspilne.media: takes the feed only an ordinary link names', async () => {
    serve({
      'https://suspilne.media/': savedPage('suspilne.media'),
      'https://suspilne.media/rss/all.rss': aFeed(UKRAINIAN)
    })

    expect(await finder.find('suspilne.media')).toEqual({ feedUrl: 'https://suspilne.media/rss/all.rss' })
  })

  it('suspilne.media: says the site refuses when it refuses the feed its homepage names', async () => {
    serve({ 'https://suspilne.media/': savedPage('suspilne.media'), 'https://suspilne.media/rss/all.rss': REFUSED })

    expect(await finder.find('suspilne.media')).toEqual({ feedMissing: 'refused' })
  })

  it('sport.ua: tries the paths of a homepage that is refused, and takes the Ukrainian copy of a Russian feed', async () => {
    serve({
      'https://sport.ua/': REFUSED,
      'https://sport.ua/rss/all': aFeed(RUSSIAN, 20),
      'https://sport.ua/uk/rss/all': aFeed(UKRAINIAN, 20)
    })

    expect(await finder.find('sport.ua')).toEqual({ feedUrl: 'https://sport.ua/uk/rss/all' })
  })

  it('sport.ua: keeps a feed in another language when the site has no Ukrainian one', async () => {
    serve({ 'https://sport.ua/': savedPage('sport.ua'), 'https://sport.ua/rss/all': aFeed(RUSSIAN) })

    expect(await finder.find('sport.ua')).toEqual({ feedUrl: 'https://sport.ua/rss/all' })
    expect(asked).toContain('https://sport.ua/uk/rss/all')
  })

  it('glavcom.ua: takes the feed only an ordinary link names, asking each address once', async () => {
    serve({ 'https://glavcom.ua/': savedPage('glavcom.ua'), 'https://glavcom.ua/xml/rss.xml': aFeed(UKRAINIAN) })

    expect(await finder.find('glavcom.ua')).toEqual({ feedUrl: 'https://glavcom.ua/xml/rss.xml' })
    expect(new Set(asked).size).toBe(asked.length)
  })

  it('expert.in.ua: says the site refuses when it refuses the homepage and every path', async () => {
    serve({ 'https://expert.in.ua/': REFUSED, 'https://expert.in.ua/feed': REFUSED })

    expect(await finder.find('expert.in.ua')).toEqual({ feedMissing: 'refused' })
  })

  it('expert.in.ua: takes the feed its homepage names when the site answers', async () => {
    serve({ 'https://expert.in.ua/': savedPage('expert.in.ua'), 'https://expert.in.ua/feed/': aFeed(UKRAINIAN) })

    expect(await finder.find('expert.in.ua')).toEqual({ feedUrl: 'https://expert.in.ua/feed/' })
  })

  it('rbc.ua: tries the Ukrainian name of the Russian feed its homepage names', async () => {
    serve({
      'https://rbc.ua/': savedPage('rbc.ua'),
      'https://www.rbc.ua/static/rss/all.rus.rss.xml': aFeed(RUSSIAN, 40),
      'https://www.rbc.ua/static/rss/all.ukr.rss.xml': aFeed(UKRAINIAN, 30)
    })

    expect(await finder.find('rbc.ua')).toEqual({ feedUrl: 'https://www.rbc.ua/static/rss/all.ukr.rss.xml' })
    // An article whose name holds `atom` inside a word is no feed
    expect(asked.filter((address) => address.includes('/news/'))).toEqual([])
  })

  it('sud.ua: takes the Ukrainian feed an ordinary link names over the Russian /rss', async () => {
    serve({
      'https://sud.ua/': savedPage('sud.ua'),
      'https://sud.ua/rss': aFeed(RUSSIAN, 50),
      'https://sud.ua/rss/rss_news_uk.xml': aFeed(UKRAINIAN, 50)
    })

    expect(await finder.find('sud.ua')).toEqual({ feedUrl: 'https://sud.ua/rss/rss_news_uk.xml' })
  })

  it('takes the Ukrainian feed with the most items', async () => {
    serve({
      'https://news.example.ua/rss': aFeed(UKRAINIAN, 10),
      'https://news.example.ua/feed.xml': aFeed(UKRAINIAN, 25),
      'https://news.example.ua/rss.xml': aFeed(RUSSIAN, 90)
    })

    expect(await finder.find('news.example.ua')).toEqual({ feedUrl: 'https://news.example.ua/feed.xml' })
  })

  it('says it found none when the site only lacks the paths, even if it refuses one it was never told of', async () => {
    serve({ 'https://news.example.ua/': savedPage('sport.ua'), 'https://news.example.ua/rss': REFUSED })

    expect(await finder.find('news.example.ua')).toEqual({ feedMissing: 'none' })
  })
})
