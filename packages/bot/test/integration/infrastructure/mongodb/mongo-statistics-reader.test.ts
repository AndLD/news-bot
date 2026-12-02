import type { Db } from 'mongodb'

import { Network } from '../../../../src/domain/network'
import { PostState } from '../../../../src/domain/post-state'
import { RunOutcome } from '../../../../src/domain/run-outcome'
import { MongoStatisticsReader } from '../../../../src/infrastructure/mongodb/mongo-statistics-reader'
import { useTestDatabase } from '../../support/test-database'

const at = (iso: string): Date => new Date(iso)
const channel = (address: string): { network: string; address: string } => ({ network: Network.Telegram, address })
const window = { from: at('2026-12-01T00:00:00Z'), to: at('2026-12-01T05:00:00Z') }

async function seedRun(db: Db, id: string, startedAt: string, extra: Record<string, unknown> = {}): Promise<void> {
  await db.collection('search_runs').insertOne({
    id,
    startedAt: at(startedAt),
    timeWindow: window,
    outcome: RunOutcome.Succeeded,
    finishedAt: at(startedAt),
    counts: { found: 10, taken: 4 },
    ...extra
  })
}

async function seedPost(db: Db, id: string, composedAt: string, extra: Record<string, unknown> = {}): Promise<void> {
  await db.collection('posts').insertOne({
    id,
    runId: `run-of-${id}`,
    listedItemIds: ['a', 'b', 'c'],
    skippedItemIds: ['d'],
    composedAt: at(composedAt),
    state: PostState.Composed,
    ...extra
  })
}

describe('MongoStatisticsReader', () => {
  const db = useTestDatabase()
  let reader: MongoStatisticsReader

  beforeAll(async () => {
    reader = new MongoStatisticsReader(db())
    await reader.ensureIndexes()
  })

  describe('countsSince', () => {
    it('counts zero over an empty store', async () => {
      expect(await reader.countsSince(at('2026-12-01T00:00:00Z'))).toEqual({
        found: 0,
        listed: 0,
        skipped: 0,
        published: 0,
        rejected: 0,
        deleted: 0
      })
    })

    it('counts what happened at the start of the period or later, and not what was a moment before', async () => {
      const since = at('2026-12-02T22:00:00Z')
      await seedRun(db(), 'before', '2026-12-02T21:59:59.999Z')
      await seedRun(db(), 'at', '2026-12-02T22:00:00Z')
      await seedRun(db(), 'after', '2026-12-03T05:00:00Z', { counts: { found: 5, taken: 1 } })
      await db()
        .collection('search_runs')
        .insertOne({ id: 'working', startedAt: at('2026-12-03T06:00:00Z'), timeWindow: window })
      await seedPost(db(), 'OLD222', '2026-12-02T21:00:00Z', {
        state: PostState.Published,
        publishedAt: at('2026-12-02T21:59:59.999Z'),
        messages: []
      })
      await seedPost(db(), 'PUB222', '2026-12-02T22:00:00Z', {
        state: PostState.Published,
        publishedAt: at('2026-12-02T22:00:01Z'),
        messages: []
      })
      await seedPost(db(), 'REJ222', '2026-12-03T05:00:00Z', {
        state: PostState.Rejected,
        rejectedAt: at('2026-12-03T05:00:05Z'),
        rejectionReason: 'x',
        listedItemIds: ['a']
      })
      await seedPost(db(), 'DEL222', '2026-12-01T05:00:00Z', {
        state: PostState.Deleted,
        publishedAt: at('2026-12-01T05:01:00Z'),
        deletedAt: at('2026-12-03T00:00:00Z'),
        messages: []
      })

      expect(await reader.countsSince(since)).toEqual({
        found: 15,
        listed: 4,
        skipped: 2,
        published: 1,
        rejected: 1,
        deleted: 1
      })
    })
  })

  describe('lastRuns', () => {
    it('lists the newest runs first up to the limit, with the post of the run and the error of a failed one', async () => {
      await seedRun(db(), 'r1', '2026-12-01T05:00:00Z')
      await seedRun(db(), 'r2', '2026-12-02T05:00:00Z', {
        outcome: RunOutcome.Failed,
        error: 'Tavily is down',
        counts: { found: 0, taken: 0 }
      })
      await seedRun(db(), 'r3', '2026-12-03T05:00:00Z')
      await db()
        .collection('search_runs')
        .insertOne({ id: 'r4', startedAt: at('2026-12-03T06:00:00Z'), timeWindow: window })
      await seedPost(db(), 'POST22', '2026-12-03T05:01:00Z', { runId: 'r3' })

      const runs = await reader.lastRuns(3)
      expect(runs.map((run) => run.id)).toEqual(['r4', 'r3', 'r2'])
      expect(runs[0]).toMatchObject({ outcome: undefined, found: 0, taken: 0, postId: undefined, error: undefined })
      expect(runs[1]).toMatchObject({ outcome: 'succeeded', found: 10, taken: 4, postId: 'POST22', timeWindow: window })
      expect(runs[2]).toMatchObject({ outcome: 'failed', error: 'Tavily is down', postId: undefined })
    })
  })

  describe('channelPosts', () => {
    it('counts the posts published to each channel and those deleted from it, and ignores the posts that reached none', async () => {
      const both = [
        { channel: channel('@a'), messageIds: ['1'] },
        { channel: channel('@b'), messageIds: ['2'] }
      ]
      await seedPost(db(), 'P1', '2026-12-01T05:00:00Z', { state: PostState.Published, messages: both })
      await seedPost(db(), 'P2', '2026-12-02T05:00:00Z', {
        state: PostState.Deleted,
        publishedAt: at('2026-12-02T05:01:00Z'),
        deletedAt: at('2026-12-03T05:00:00Z'),
        messages: [both[0]]
      })
      await seedPost(db(), 'P3', '2026-12-03T05:00:00Z')
      await seedPost(db(), 'P4', '2026-12-03T06:00:00Z', { state: PostState.Rejected })

      expect(await reader.channelPosts()).toEqual([
        { channel: channel('@a'), published: 2, deleted: 1, missed: 0 },
        { channel: channel('@b'), published: 1, deleted: 0, missed: 0 }
      ])
    })
  })

  describe('channelPosts with the channels that missed a post', () => {
    it('counts the posts a channel missed, also for a channel that took none, and ignores a post stored before the misses were kept', async () => {
      const miss = (address: string): Record<string, unknown> => ({
        channel: channel(address),
        reason: 'x',
        messageIds: []
      })
      await seedPost(db(), 'P1', '2026-12-01T05:00:00Z', {
        state: PostState.Published,
        messages: [{ channel: channel('@a'), messageIds: ['1'] }],
        missed: [miss('@b')]
      })
      await seedPost(db(), 'P2', '2026-12-02T05:00:00Z', {
        state: PostState.Deleted,
        messages: [{ channel: channel('@a'), messageIds: ['2'] }],
        missed: [miss('@a2'), miss('@b')]
      })
      await seedPost(db(), 'P3', '2026-12-03T05:00:00Z', {
        state: PostState.Published,
        messages: [{ channel: channel('@a'), messageIds: ['3'] }]
      })

      expect(await reader.channelPosts()).toEqual([
        { channel: channel('@a'), published: 3, deleted: 1, missed: 0 },
        { channel: channel('@a2'), published: 0, deleted: 0, missed: 1 },
        { channel: channel('@b'), published: 0, deleted: 0, missed: 2 }
      ])
    })
  })

  describe('recentPosts', () => {
    it('lists the newest posts first up to the limit, with id, time, number of items and state', async () => {
      await seedPost(db(), 'P1', '2026-12-01T05:00:00Z')
      await seedPost(db(), 'P2', '2026-12-02T05:00:00Z', { state: PostState.Rejected })
      await seedPost(db(), 'P3', '2026-12-03T05:00:00Z', { state: PostState.Published, listedItemIds: ['a'] })

      expect(await reader.recentPosts(2)).toEqual([
        { id: 'P3', composedAt: at('2026-12-03T05:00:00Z'), itemCount: 1, state: PostState.Published },
        { id: 'P2', composedAt: at('2026-12-02T05:00:00Z'), itemCount: 3, state: PostState.Rejected }
      ])
    })
  })
})
