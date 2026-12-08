import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatFeedChange, formatFeeds, formatFeedSearch } from '../../../src/interfaces/admin-bot/format-feeds'

describe('the answers of /feeds', () => {
  it('say when there is no feed and no outlet without one', () => {
    expect(formatFeeds({ feeds: [], missing: [] })).toBe(`${AdminBotText.NoFeeds}\n\n${AdminBotText.FeedsUsage}`)
  })

  it('show a feed that failed with no reason, and one that answered with no count', () => {
    const at = new Date('2026-12-09T05:00:00Z')
    const text = formatFeeds({
      feeds: [
        { domain: 'a.ua', url: 'u1', origin: 'found', state: { url: 'u1', failedAt: at } },
        { domain: 'b.ua', url: 'u2', origin: 'found', state: { url: 'u2', answeredAt: at } }
      ],
      missing: [{ domain: 'c.ua', reason: 'removed' }]
    })

    expect(text).toContain('a.ua — знайдена; не відповіла 09.12, 07:00: \n')
    expect(text).toContain('b.ua — знайдена; відповіла 09.12, 07:00, новин: 0')
    expect(text).toContain('c.ua — прибрана вручну')
  })

  it('say what an address that is no feed gave, and when an added feed’s outlet is off', () => {
    expect(formatFeedChange({ outcome: 'notAFeed', domain: 'a.ua', reason: 'x'.repeat(150) })).toBe(
      AdminBotText.FeedNotAFeed('x'.repeat(100))
    )
    expect(formatFeedChange({ outcome: 'added', domain: 'a.ua', items: 2, off: true })).toBe(
      AdminBotText.FeedAddedOff('a.ua', 2)
    )
  })

  it('say when a search found no new feed', () => {
    expect(formatFeedSearch({ searched: 2, found: [] })).toBe('Перевірено видань: 2. Нових стрічок не знайдено.')
  })
})
