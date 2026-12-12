import { FindFeeds } from '../../../../src/application/outlets/find-feeds'
import { HomepageFeedFinder } from '../../../../src/infrastructure/rss/homepage-feed-finder'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'
import { StubServer, type StubReply } from '../../../support/stubs/stub-server'

/** The homepages of every outlet, each under a path of its domain; no page names a feed. */
class SitesStub extends StubServer {
  protected override handle(): StubReply {
    return { status: 404, body: 'Not found', contentType: 'text/plain' }
  }
}

const NOW = new Date('2026-12-09T05:00:00Z')
const RULES = { nonUkrainianLetters: ['ы', 'э', 'ъ', 'ё'], notes: [] }

// I-28: the search of the feeds, with the real finder against stub sites, never asks a site whose feed the sources file lists
describe('the search of the feeds and the sources file', () => {
  const sites = new SitesStub()

  beforeAll(async () => {
    await sites.start()
  })

  afterAll(async () => {
    await sites.stop()
  })

  beforeEach(() => {
    sites.clearRequests()
  })

  const findFeeds = (fileFeeds: readonly { readonly domain: string }[]): FindFeeds =>
    new FindFeeds({
      outlets: new MemoryOutlets([anOutlet('pravda.com.ua'), anOutlet('other.ua')]),
      states: { all: () => Promise.resolve([]) },
      finder: new HomepageFeedFinder({
        rules: RULES,
        homeOf: (domain) => `${sites.url}/${domain}/`,
        requestTimeoutMs: 1000
      }),
      clock: { now: () => NOW },
      blocked: [],
      fileFeeds,
      log: { info: () => undefined }
    })
  // Each outlet's homepage is under a path of its domain; the usual paths of a feed are at the root of the stub, shared by all
  const askedSites = (): string[] =>
    ['pravda.com.ua', 'other.ua'].filter((domain) => sites.requests.some(({ path }) => path === `/${domain}/`))

  it('does not ask the site of an outlet whose feed is in the file, and asks it once the file drops the feed', async () => {
    expect(await findFeeds([{ domain: 'www.pravda.com.ua' }]).all()).toEqual({ searched: 1, found: [] })
    expect(askedSites()).toEqual(['other.ua'])

    sites.clearRequests()
    expect(await findFeeds([]).all()).toEqual({ searched: 2, found: [] })
    expect(askedSites().sort()).toEqual(['other.ua', 'pravda.com.ua'])
  })
})
