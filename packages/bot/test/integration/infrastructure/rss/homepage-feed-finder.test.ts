import { alternateFeedsOf, HomepageFeedFinder } from '../../../../src/infrastructure/rss/homepage-feed-finder'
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
    finder = new HomepageFeedFinder({ homeOf: () => `${site.url}/`, requestTimeoutMs: 1000 })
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

  it('finds the first feed the homepage names that answers with a feed', async () => {
    site.pages.set('/', fixtureReply('rss/homepage-alternate.html'))
    site.pages.set('/feeds/all.xml', ATOM)

    expect(await finder.find('news.example.ua')).toBe(`${site.url}/feeds/all.xml?lang=uk&full=1`)
  })

  it('tries /rss, then /feed, when the homepage names no feed, and skips one that is not a feed', async () => {
    site.pages.set('/', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/rss', fixtureReply('rss/homepage-plain.html'))
    site.pages.set('/feed', FEED)

    expect(await finder.find('media.example.ua')).toBe(`${site.url}/feed`)
    expect(site.requests.map(({ path }) => path)).toEqual(['/', '/rss', '/feed'])
  })

  it('finds no feed when none answers, the homepage itself included', async () => {
    expect(await finder.find('media.example.ua')).toBeUndefined()
  })

  it('asks https://<domain>/ unless told another homepage', async () => {
    // A port nothing listens on, so the default homepage is asked and refused at once
    expect(await new HomepageFeedFinder({ requestTimeoutMs: 1000 }).find('127.0.0.1:1')).toBeUndefined()
  })

  it('finds no feed when the site cannot be reached', async () => {
    const unreachable = new HomepageFeedFinder({ homeOf: () => 'http://127.0.0.1:1/' })
    expect(await unreachable.find('media.example.ua')).toBeUndefined()
  })
})
