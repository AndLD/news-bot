import { alternateFeedsOf } from '../../../../src/infrastructure/rss/feed-addresses'
import { HomepageFeedFinder } from '../../../../src/infrastructure/rss/homepage-feed-finder'
import { fixtureReply } from '../../../support/stubs/replay-stub'
import { StubServer, type RecordedRequest, type StubReply } from '../../../support/stubs/stub-server'

/** A site whose pages are the replies given by path; any other path is not found. */
class SiteStub extends StubServer {
  pages = new Map<string, StubReply>()

  protected override handle(request: RecordedRequest): StubReply {
    return this.pages.get(request.path) ?? { status: 404, body: 'Not found', contentType: 'text/plain' }
  }
}

const FEED = fixtureReply('rss/outlet-feed.xml')
const ATOM = fixtureReply('rss/outlet-feed-atom.xml')
const RULES = { nonUkrainianLetters: ['ы', 'э', 'ъ', 'ё'], notes: [] }

describe('HomepageFeedFinder', () => {
  const site = new SiteStub()
  let finder: HomepageFeedFinder

  beforeAll(async () => {
    await site.start()
  })

  afterAll(async () => {
    await site.stop()
  })

  beforeEach(() => {
    site.clearRequests()
    site.pages = new Map()
    finder = new HomepageFeedFinder({ rules: RULES, homeOf: () => `${site.url}/`, requestTimeoutMs: 1000 })
  })

  it('reads the feeds a saved homepage names in its alternate links of RSS or Atom, resolved against it', () => {
    const page = fixtureReply('rss/homepage-alternate.html').body as string
    expect(alternateFeedsOf(page, 'https://news.example.ua/')).toEqual([
      'https://news.example.ua/feeds/all.xml?lang=uk&full=1',
      'https://news.example.ua/atom.xml'
    ])
    expect(
      alternateFeedsOf(fixtureReply('rss/homepage-plain.html').body as string, 'https://media.example.ua/')
    ).toEqual([])
    expect(
      alternateFeedsOf('<link rel="alternate" type="application/rss+xml" href="http://[bad">', 'https://a.ua/')
    ).toEqual([])
  })

  it('takes a feed the homepage names that answers with one', async () => {
    site.pages.set('/', fixtureReply('rss/homepage-alternate.html'))
    site.pages.set('/feeds/all.xml', ATOM)

    expect(await finder.find('news.example.ua')).toEqual({ feedUrl: `${site.url}/feeds/all.xml?lang=uk&full=1` })
  })

  it('tries the usual paths when the homepage names no feed, and skips one that is not a feed', async () => {
    site.pages.set('/', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/rss', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/feed', FEED)

    expect(await finder.find('media.example.ua')).toEqual({ feedUrl: `${site.url}/feed` })
    expect(site.requests.map(({ path }) => path)).toEqual([
      '/',
      '/rss',
      '/feed',
      '/rss/all',
      '/rss/all.rss',
      '/rss.xml',
      '/feed.xml',
      '/xml/rss.xml'
    ])
  })

  it('finds and reads a feed that a cache plugin adds a comment to, after its end (I-30)', async () => {
    const body = `${FEED.body as string}\n<!-- Performance optimized by W3 Total Cache. -->\n`
    site.pages.set('/', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/feed', { ...FEED, body })

    expect(await finder.find('media.example.ua')).toEqual({ feedUrl: `${site.url}/feed` })
    expect(await finder.read(`${site.url}/feed`)).toEqual({ items: 6 })
  })

  it('says what an address an administrator adds gives (task 8.8)', async () => {
    site.pages.set('/feed', FEED)
    site.pages.set('/page', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/refused', { status: 403, body: 'Forbidden', contentType: 'text/plain' })

    expect(await finder.read(`${site.url}/feed`)).toEqual({ items: 6 })
    expect(await finder.read(`${site.url}/page`)).toEqual({ reason: 'the answer is not a feed' })
    expect(await finder.read(`${site.url}/refused`)).toEqual({ reason: 'the site refuses the request' })
    expect(await finder.read(`${site.url}/missing`)).toEqual({ reason: 'it does not answer' })
  })

  it('finds no feed when none answers, the homepage itself included', async () => {
    expect(await finder.find('media.example.ua')).toEqual({ feedMissing: 'none' })
  })

  it('says the site refused when it refused the homepage and gave no feed', async () => {
    site.pages.set('/', { status: 403, body: 'Forbidden', contentType: 'text/plain' })

    expect(await finder.find('media.example.ua')).toEqual({ feedMissing: 'refused' })
  })

  it('asks https://<domain>/ unless told another homepage', async () => {
    // A port nothing listens on, so the default homepage is asked and refused at once
    const defaults = new HomepageFeedFinder({ rules: RULES, requestTimeoutMs: 1000 })
    expect(await defaults.find('127.0.0.1:1')).toEqual({ feedMissing: 'none' })
  })

  it('finds no feed when the site cannot be reached', async () => {
    const unreachable = new HomepageFeedFinder({ rules: RULES, homeOf: () => 'http://127.0.0.1:1/' })
    expect(await unreachable.find('media.example.ua')).toEqual({ feedMissing: 'none' })
  })
})
