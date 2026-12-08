import {
  ClearOutcome,
  type ClearResult,
  ClearRun,
  CONFIRMATION_MS
} from '../../../../src/application/clearing/clear-run'
import { MessageDeleteFailed } from '../../../../src/application/errors/message-delete-failed'
import { StoreFailed } from '../../../../src/application/errors/store-failed'
import type { ErasedRun, RunDataRepository, RunIdPlace } from '../../../../src/application/ports/run-data-repository'
import { Network } from '../../../../src/domain/network'
import type { OutletsOfRun } from '../../../../src/domain/outlet'
import type { Post } from '../../../../src/domain/post'
import { PostState } from '../../../../src/domain/post-state'
import type { SearchRun } from '../../../../src/domain/search-run'
import { aSucceededRun } from '../../../support/builders/run-result'
import { anOutlet } from '../../../support/fakes/memory-outlets'

const ADMINISTRATOR = 7
const OTHER = 8
const NOW = new Date('2026-12-03T06:00:00Z').getTime()
const channel = (address: string): { network: typeof Network.Telegram; address: string } => ({
  network: Network.Telegram,
  address
})
const fields = { runId: 'run-1', listedItemIds: ['n1'], skippedItemIds: [], composedAt: new Date(NOW) }
const published: Post = {
  ...fields,
  id: 'POST01',
  state: PostState.Published,
  publishedAt: new Date(NOW),
  messages: [{ channel: channel('@one'), messageIds: ['10', '11'] }],
  missed: [
    { channel: channel('@two'), reason: 'refused', messageIds: ['20'] },
    { channel: channel('@three'), reason: 'refused', messageIds: [] }
  ]
}

describe('clearing a run', () => {
  let now: number
  let runs: Map<string, SearchRun>
  let newest: string
  let posts: Post[]
  let outlets: OutletsOfRun
  let places: (() => readonly RunIdPlace[])[]
  let refused: Set<string>
  let eraseFails: boolean
  /** What was done, in order. */
  const done: string[] = []
  const logged: { level: string; fields: object; message: string }[] = []

  const data: RunDataRepository = {
    read: () => Promise.resolve({ posts, newsItems: 2, candidates: 5, outlets }),
    erase: (runId, withoutRun) => {
      done.push(`erase ${runId}`)
      if (eraseFails) {
        return Promise.reject(new StoreFailed('delete the data', new Error('down')))
      }
      runs.delete(runId)
      const erased: ErasedRun = { posts: posts.length, newsItems: 2, candidates: 5, outlets: withoutRun(outlets) }
      return Promise.resolve(erased)
    },
    placesOf: () =>
      new Promise((resolve) => {
        resolve(places.shift()?.() ?? [])
      })
  }
  let clearRun: ClearRun

  beforeEach(() => {
    now = NOW
    runs = new Map([
      ['run-1', aSucceededRun(5, 2)],
      ['run-2', { ...aSucceededRun(5, 2), id: 'run-2' }]
    ])
    newest = 'run-1'
    posts = [published]
    outlets = { stored: [], kept: [], keptByOthers: [] }
    places = []
    refused = new Set()
    eraseFails = false
    done.length = 0
    logged.length = 0
    clearRun = new ClearRun({
      runs: {
        findById: (id) => Promise.resolve(runs.get(id)),
        latest: () => Promise.resolve(runs.get(newest))
      },
      data,
      deleter: {
        deleteMessage: ({ address }, messageId) => {
          done.push(`delete ${address}/${messageId}`)
          return refused.has(messageId)
            ? Promise.reject(new MessageDeleteFailed("message can't be deleted"))
            : Promise.resolve()
        }
      },
      clock: { now: () => new Date(now) },
      log: {
        info: (details, message) => logged.push({ level: 'info', fields: details, message }),
        warn: (details, message) => logged.push({ level: 'warn', fields: details, message })
      },
      outletSettings: { minKeptRuns: 2, maxAdded: 30, neverAdd: [] },
      blocked: []
    })
  })

  const outcomeOf = async (result: Promise<ClearResult>): Promise<string> => (await result).outcome

  it('shows what the run left and changes nothing', async () => {
    outlets = {
      stored: [
        anOutlet('a.ua', { addedByRun: 'run-1' }),
        anOutlet('b.ua', { addedByRun: 'run-1', switchedByHand: true })
      ],
      kept: [],
      keptByOthers: []
    }

    expect(await clearRun.show(ADMINISTRATOR, 'run-1')).toEqual({
      outcome: ClearOutcome.Shown,
      shown: {
        runId: 'run-1',
        run: aSucceededRun(5, 2),
        isNewest: true,
        posts: [published],
        newsItems: 2,
        candidates: 5,
        outlets: { removed: ['a.ua'], staying: ['b.ua'], counted: [] }
      }
    })
    expect(done).toEqual([])
  })

  it('says when the run is not the newest', async () => {
    newest = 'run-2'
    expect(await clearRun.show(ADMINISTRATOR, 'run-1')).toMatchObject({ shown: { isNewest: false } })
  })

  it('clears the run shown: the messages first, then the store, then the check, and logs who did it', async () => {
    await clearRun.show(ADMINISTRATOR, 'run-1')
    places = [() => (done.push('check'), [])]

    const result = await clearRun.clear(ADMINISTRATOR, 'run-1')

    expect(done).toEqual(['delete @one/10', 'delete @one/11', 'delete @two/20', 'erase run-1', 'check'])
    const none = { removed: [], staying: [], counted: [] }
    expect(result).toEqual({
      outcome: ClearOutcome.Cleared,
      runId: 'run-1',
      wasNewest: true,
      messages: 3,
      erased: { posts: 1, newsItems: 2, candidates: 5, outlets: none },
      left: []
    })
    expect(logged).toEqual([
      {
        level: 'info',
        message: 'a search run was cleared',
        fields: {
          administratorId: ADMINISTRATOR,
          runId: 'run-1',
          messages: 3,
          posts: 1,
          newsItems: 2,
          candidates: 5,
          outlets: [],
          left: []
        }
      }
    ])
  })

  it.each([PostState.Composed, PostState.Rejected, PostState.Deleted])(
    'deletes no message of a post that is %s',
    async (state) => {
      posts = [{ ...published, state, rejectedAt: new Date(NOW), rejectionReason: 'r', deletedAt: new Date(NOW) }]
      await clearRun.show(ADMINISTRATOR, 'run-1')

      expect(await clearRun.clear(ADMINISTRATOR, 'run-1')).toMatchObject({ outcome: ClearOutcome.Cleared, messages: 0 })
      expect(done).toEqual(['erase run-1'])
    }
  )

  describe('needs a confirmation, and otherwise shows the run and changes nothing', () => {
    afterEach(() => {
      expect(done).toEqual([])
    })

    it('when the run was never shown, and then takes that showing as one', async () => {
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Shown)
      posts = []
      await clearRun.show(ADMINISTRATOR, 'run-1')
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Cleared)
      expect(done.splice(0)).toEqual(['erase run-1'])
    })

    it('when another administrator was shown it', async () => {
      await clearRun.show(OTHER, 'run-1')
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Shown)
    })

    it('when another run was shown', async () => {
      await clearRun.show(ADMINISTRATOR, 'run-2')
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Shown)
    })

    it('when it was shown more than 10 minutes ago', async () => {
      await clearRun.show(ADMINISTRATOR, 'run-1')
      now = NOW + CONFIRMATION_MS + 1
      expect(CONFIRMATION_MS).toBe(600_000)
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Shown)
    })

    it('when a newer run came since, so that the limits of an older one hold', async () => {
      await clearRun.show(ADMINISTRATOR, 'run-1')
      newest = 'run-2'
      expect(await clearRun.clear(ADMINISTRATOR, 'run-1')).toMatchObject({ shown: { isNewest: false } })
    })

    it('when the state of its post changed since', async () => {
      posts = [{ ...fields, id: 'POST01', state: PostState.Composed }]
      await clearRun.show(ADMINISTRATOR, 'run-1')
      posts = [published]
      expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Shown)
    })
  })

  it('clears at the end of the 10 minutes, and forgets the showings that are over', async () => {
    await clearRun.show(ADMINISTRATOR, 'run-2')
    now = NOW + 1
    await clearRun.show(ADMINISTRATOR, 'run-1')
    now = NOW + 1 + CONFIRMATION_MS
    await clearRun.show(OTHER, 'run-1')
    expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Cleared)
    expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-2'))).toBe(ClearOutcome.Shown)
  })

  it('leaves the store when a message cannot be deleted, tries every other one, and clears on the next confirmation', async () => {
    refused.add('10')
    await clearRun.show(ADMINISTRATOR, 'run-1')

    expect(await clearRun.clear(ADMINISTRATOR, 'run-1')).toEqual({
      outcome: ClearOutcome.MessagesLeft,
      runId: 'run-1',
      failures: [
        { channel: channel('@one'), messageId: '10', reason: expect.stringContaining("can't be deleted") as string }
      ]
    })
    expect(done).toEqual(['delete @one/10', 'delete @one/11', 'delete @two/20'])
    expect(logged.map(({ level }) => level)).toEqual(['warn'])

    refused.clear()
    expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Cleared)
  })

  it('throws a failure of the transaction, and clears on the next confirmation', async () => {
    eraseFails = true
    await clearRun.show(ADMINISTRATOR, 'run-1')
    await expect(clearRun.clear(ADMINISTRATOR, 'run-1')).rejects.toBeInstanceOf(StoreFailed)

    eraseFails = false
    expect(await outcomeOf(clearRun.clear(ADMINISTRATOR, 'run-1'))).toBe(ClearOutcome.Cleared)
  })

  it('says what is left, and a run that is gone is shown while anything has its id', async () => {
    const left = [{ collection: 'posts', documents: 1 }]
    await clearRun.show(ADMINISTRATOR, 'run-1')
    places = [() => left, () => left, () => []]

    expect(await clearRun.clear(ADMINISTRATOR, 'run-1')).toMatchObject({ outcome: ClearOutcome.Cleared, left })
    const again = await clearRun.show(ADMINISTRATOR, 'run-1')
    expect(again).toMatchObject({ outcome: ClearOutcome.Shown, shown: { isNewest: false } })
    expect('shown' in again && again.shown).not.toHaveProperty('run')
    expect(await clearRun.show(ADMINISTRATOR, 'run-1')).toEqual({ outcome: ClearOutcome.NotFound, runId: 'run-1' })
    expect(await clearRun.clear(ADMINISTRATOR, 'run-1')).toEqual({ outcome: ClearOutcome.NotFound, runId: 'run-1' })
  })

  it('is still cleared when the store cannot be asked what is left', async () => {
    await clearRun.show(ADMINISTRATOR, 'run-1')
    places = [
      () => {
        throw new StoreFailed('look for the id', new Error('down'))
      }
    ]
    const result = await clearRun.clear(ADMINISTRATOR, 'run-1')
    expect(result).toMatchObject({ outcome: ClearOutcome.Cleared, left: undefined })
    expect(logged.map(({ level }) => level)).toEqual(['warn', 'info'])
  })

  it('does not hide a defect in the check', async () => {
    await clearRun.show(ADMINISTRATOR, 'run-1')
    places = [
      () => {
        throw new TypeError('a defect')
      }
    ]
    await expect(clearRun.clear(ADMINISTRATOR, 'run-1')).rejects.toBeInstanceOf(TypeError)
  })
})
