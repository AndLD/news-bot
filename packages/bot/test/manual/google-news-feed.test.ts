import { createTimeWindow } from '../../src/domain/time-window'
import { GoogleNewsSearcher } from '../../src/infrastructure/google-news/google-news-searcher'
import { GOOGLE_NEWS_RSS_URL } from '../../src/infrastructure/owner-files/owner-file-schemas'

// Google News' RSS feed as it answers now (task 8.2): run by hand with `npm run test:manual -w packages/bot`. The feed is unofficial, so a
// change of its format shows here first: one request of a short query of the shipped criteria for the last day, in the Ukrainian edition.
// The items found are printed for the reader to judge.
const QUERY = 'мобілізація ТЦК'

describe('Google News’ RSS feed, live', () => {
  it('answers a short Ukrainian query of the last day with items of Ukrainian outlets, each titled, linked and dated', async () => {
    const to = new Date()
    const window = createTimeWindow(new Date(to.getTime() - 24 * 60 * 60 * 1000), to)
    const searcher = new GoogleNewsSearcher({
      url: GOOGLE_NEWS_RSS_URL,
      edition: { hl: 'uk', gl: 'UA', ceid: 'UA:uk' },
      requestSpacingMs: 0
    })

    const news = await searcher.search(QUERY, window)

    process.stdout.write(
      `${news.map(({ title, source, publishedAt }) => `${publishedAt.toISOString()} ${source}: ${title}`).join('\n')}\n`
    )
    expect(news.length).toBeGreaterThan(0)
    for (const item of news) {
      expect(item.link).toMatch(/^https:\/\/news\.google\.com\/rss\/articles\//)
      expect(item.source).toMatch(/^[\w.-]+\.[a-z]{2,}$/)
    }
    // A title may hold ` - ` of its own; most ending with it would mean the outlet's name is no longer cut off
    expect(news.filter(({ title }) => / - [^-]+$/.test(title)).length).toBeLessThan(news.length / 2)
    expect(new Set(news.map(({ source }) => source)).size).toBeGreaterThan(1)
  })
})
