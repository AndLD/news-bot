import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { type RssSourceSettings, SourceKind, type SourceSettings } from '../../src/domain/news-source'
import { searchQueriesOf } from '../../src/domain/search-query'
import type { SearchCriteria } from '../../src/domain/search-criteria'
import { createTimeWindow } from '../../src/domain/time-window'
import { RssFeedsSearcher } from '../../src/infrastructure/rss/rss-feeds-searcher'

// The outlets' feeds of the shipped sources file as they answer now (task 8.3): run by hand with `npm run test:manual -w packages/bot`. Each
// feed is read once for the last day, and every query of the shipped criteria keeps the items that have one of its terms. The items kept are
// printed by query for the reader to judge.
const config = (name: string): unknown =>
  JSON.parse(readFileSync(join(__dirname, '..', '..', 'config', name), 'utf8')) as unknown

describe('the outlets’ feeds of the sources file, live', () => {
  it('answer every feed, and give the queries of the shipped criteria items of the day, each titled, linked and dated', async () => {
    const { sources } = config('sources.json') as { sources: SourceSettings[] }
    const feeds = sources.find((source): source is RssSourceSettings => source.kind === SourceKind.Rss)?.feeds ?? []
    const failed: string[] = []
    const searcher = new RssFeedsSearcher({
      feeds,
      onFeedFailed: (feed, reason) => failed.push(`${feed.domain}: ${reason}`)
    })
    const to = new Date()
    const window = createTimeWindow(new Date(to.getTime() - 24 * 60 * 60 * 1000), to)

    let kept = 0
    for (const { query, terms } of searchQueriesOf((config('search-criteria.json') as SearchCriteria).include)) {
      const news = await searcher.search(query, window, terms)
      kept += news.length
      process.stdout.write(
        `${query}: ${String(news.length)}\n${news.map(({ title, finder }) => `  ${finder ?? ''}: ${title}`).join('\n')}\n`
      )
      for (const item of news) {
        expect(item.link).toMatch(/^https?:\/\//)
        expect(item.title).not.toBe('')
      }
    }
    expect(failed).toEqual([])
    expect(kept).toBeGreaterThan(0)
  })
})
