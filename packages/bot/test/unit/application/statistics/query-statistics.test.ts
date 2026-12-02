import type { StatisticsReader } from '../../../../src/application/ports/statistics-reader'
import { LIST_LENGTH, QueryStatistics } from '../../../../src/application/statistics/query-statistics'
import { PostState } from '../../../../src/domain/post-state'
import type { PeriodCounts } from '../../../../src/domain/statistics'

const countsOf = (found: number): PeriodCounts => ({
  found,
  listed: 0,
  skipped: 0,
  published: 0,
  rejected: 0,
  deleted: 0
})

describe('QueryStatistics', () => {
  const asked: Date[] = []
  const limits: number[] = []
  const reader: StatisticsReader = {
    countsSince: (since) => {
      asked.push(since)
      return Promise.resolve(countsOf(asked.length))
    },
    lastRuns: (limit) => {
      limits.push(limit)
      return Promise.resolve([])
    },
    channelPosts: () => Promise.resolve([]),
    recentPosts: (limit) => {
      limits.push(limit)
      return Promise.resolve([{ id: 'ABC234', composedAt: new Date(0), itemCount: 2, state: PostState.Published }])
    }
  }
  const statistics = new QueryStatistics({ reader, clock: { now: () => new Date('2026-12-03T10:00:00Z') } })

  it('counts from the start of today in Kyiv time, 7 days ago and 30 days ago', async () => {
    const counts = await statistics.counts()
    expect(asked.map((date) => date.toISOString())).toEqual([
      '2026-12-02T22:00:00.000Z',
      '2026-11-26T10:00:00.000Z',
      '2026-11-03T10:00:00.000Z'
    ])
    expect(counts.today.found).toBe(1)
    expect(counts.last30Days.found).toBe(3)
  })

  it('lists the last runs and the recent posts a fixed number long, and the posts of each channel', async () => {
    expect(await statistics.lastRuns()).toEqual([])
    expect(await statistics.recentPosts()).toHaveLength(1)
    expect(limits).toEqual([LIST_LENGTH, LIST_LENGTH])
    expect(await statistics.channelPosts()).toEqual([])
  })
})
