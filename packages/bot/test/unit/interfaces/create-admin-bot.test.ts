import { ClearOutcome, type ClearResult, type ShowResult } from '../../../src/application/clearing/clear-run'
import { DeleteOutcome, type DeleteResult } from '../../../src/application/post/delete-post'
import { SwitchOutcome } from '../../../src/application/schedule/schedule-switch'
import { ScheduleTimes } from '../../../src/application/schedule/schedule-times'
import { BreakdownOutcome, type BreakdownResult } from '../../../src/application/search/run-breakdowns'
import type { RunResult } from '../../../src/application/search/search-runner'
import { ResendOutcome, type ResendResult } from '../../../src/application/post/resend-post'
import { PostState } from '../../../src/domain/post-state'
import { Network } from '../../../src/domain/network'
import { ManageFeeds } from '../../../src/application/outlets/manage-feeds'
import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatBreakdownHelp } from '../../../src/interfaces/admin-bot/format-breakdown'
import { createAdminBot, type AdminBotOptions } from '../../../src/interfaces/admin-bot/create-admin-bot'
import { formatRunResult } from '../../../src/interfaces/admin-bot/format-run-result'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { aRunResult, aSucceededRun, PostResultOf } from '../../support/builders/run-result'
import { MemoryScheduleTimes, RecordingScheduleTarget } from '../../support/fakes/memory-schedule-times'
import { MemorySourceSwitches } from '../../support/fakes/memory-source-switches'
import { anOutlet, MemoryOutlets } from '../../support/fakes/memory-outlets'
import { OutletSwitch } from '../../../src/application/outlets/outlet-switch'
import { aSource, sourcesOf } from '../../support/builders/source'

const ADMIN = 7
const sent: { method: string; payload: Record<string, unknown> }[] = []
const errors: object[] = []
const deleted: string[] = []
let deletion: () => Promise<DeleteResult> | undefined = () => Promise.resolve({ outcome: DeleteOutcome.Deleted })
let switching: () => Promise<SwitchOutcome> = () => Promise.resolve(SwitchOutcome.Changed)
const switched: string[] = []
let starting: () => Promise<RunResult> | undefined = () => undefined
const triggers: RunTrigger[] = []
let resending: () => Promise<ResendResult> | undefined = () => undefined
const resent: string[] = []
let clearing: () => Promise<ClearResult> | undefined = () => undefined
let showing: () => Promise<ShowResult> = () => Promise.reject(new Error('the store is down'))
const clearAsked: string[] = []
let paused = false
let storedTimes = new MemoryScheduleTimes()
let armedTimes = new RecordingScheduleTarget()
let breakdown: (runId: string | undefined) => Promise<BreakdownResult> = () =>
  Promise.resolve({ outcome: BreakdownOutcome.NoRun })
const breakdownsAsked: (string | undefined)[] = []
let sourceSwitches = new MemorySourceSwitches()
let outletStore = new MemoryOutlets()
let feedSearch: AdminBotOptions['findFeeds']['all'] = () => Promise.resolve(undefined)
const noSearch = { search: () => Promise.resolve([]) }

async function botWith(statistics: Partial<AdminBotOptions['statistics']>): Promise<ReturnType<typeof createAdminBot>> {
  const bot = createAdminBot({
    token: '1:token',
    apiUrl: 'http://localhost:1',
    access: { isAdministrator: (id) => Promise.resolve(id === ADMIN) },
    statistics: {
      counts: () => Promise.reject(new Error('the store is down')),
      lastRuns: () => Promise.resolve([]),
      channelPosts: () => Promise.resolve([]),
      recentPosts: () => Promise.resolve([]),
      ...statistics
    },
    deletePost: {
      delete: (postId) => {
        deleted.push(postId)
        return deletion()
      }
    },
    scheduleSwitch: {
      pause: () => {
        switched.push('pause')
        return switching()
      },
      resume: () => {
        switched.push('resume')
        return switching()
      },
      isPaused: () => Promise.resolve(paused)
    },
    scheduleTimes: new ScheduleTimes({ store: storedTimes, defaults: ['07:00', '16:00'], schedule: armedTimes }),
    runner: {
      start: (trigger) => {
        triggers.push(trigger)
        return starting()
      },
      resend: (postId) => {
        resent.push(postId)
        return resending()
      },
      clear: (administratorId, runId) => {
        clearAsked.push(`clear ${String(administratorId)} ${runId}`)
        return clearing()
      }
    },
    clearRun: {
      show: (administratorId, runId) => {
        clearAsked.push(`show ${String(administratorId)} ${runId}`)
        return showing()
      }
    },
    excludedGroups: ['Фронт і бойові дії'],
    feeds: new ManageFeeds({
      owner: [{ domain: 'pravda.com.ua', url: 'https://www.pravda.com.ua/rss/' }],
      outlets: outletStore,
      states: { all: () => Promise.resolve([]), answered: () => Promise.resolve() },
      reader: { read: () => Promise.resolve({ items: 7 }) },
      clock: { now: () => new Date('2026-12-09T05:00:00Z') },
      refused: ['ukr.net']
    }),
    findFeeds: { all: () => feedSearch() },
    breakdowns: {
      of: (runId) => {
        breakdownsAsked.push(runId)
        return breakdown(runId)
      }
    },
    sources: sourcesOf([aSource(noSearch, 'tavily'), aSource(noSearch, 'rss', { enabled: false })], {
      switches: sourceSwitches
    }),
    outlets: new OutletSwitch(outletStore),
    log: { error: (fields) => errors.push(fields) }
  })
  bot.api.config.use((_previous, method, payload) => {
    sent.push({ method, payload: payload })
    return Promise.resolve({
      ok: true,
      result: method === 'getMe' ? { id: 1, is_bot: true, first_name: 'Bot', username: 'bot' } : true
    } as never)
  })
  await bot.init()
  return bot
}

const command = (userId: number, text: string): Parameters<ReturnType<typeof createAdminBot>['handleUpdate']>[0] => ({
  update_id: 1,
  message: {
    message_id: 1,
    date: 1,
    from: { id: userId, is_bot: false, first_name: 'Person' },
    chat: { id: userId, type: 'private', first_name: 'Person' },
    text,
    entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
  }
})

describe('the admin bot commands', () => {
  beforeEach(() => {
    sent.length = 0
    errors.length = 0
    deleted.length = 0
    deletion = () => Promise.resolve({ outcome: DeleteOutcome.Deleted })
    switching = () => Promise.resolve(SwitchOutcome.Changed)
    switched.length = 0
    starting = () => undefined
    triggers.length = 0
    resending = () => undefined
    resent.length = 0
    clearing = () => undefined
    showing = () => Promise.reject(new Error('the store is down'))
    clearAsked.length = 0
    paused = false
    storedTimes = new MemoryScheduleTimes()
    armedTimes = new RecordingScheduleTarget()
    breakdown = () => Promise.resolve({ outcome: BreakdownOutcome.NoRun })
    breakdownsAsked.length = 0
    sourceSwitches = new MemorySourceSwitches()
    outletStore = new MemoryOutlets()
  })

  it('answers each statistics command of an administrator from the statistics', async () => {
    const bot = await botWith({})
    for (const text of ['/runs', '/channels', '/posts']) {
      await bot.handleUpdate(command(ADMIN, text))
    }
    expect(sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])).toEqual([
      AdminBotText.NoRuns,
      AdminBotText.NoChannels,
      AdminBotText.NoPosts
    ])
  })

  it('apologises and logs when the store fails', async () => {
    const bot = await botWith({})
    await bot.handleUpdate(command(ADMIN, '/stats'))
    expect(sent.find((call) => call.method === 'sendMessage')?.payload['text']).toBe(AdminBotText.Failed)
    expect(errors).toEqual([expect.objectContaining({ command: 'stats' })])
  })

  it('answers a stranger nothing', async () => {
    const bot = await botWith({})
    await bot.handleUpdate(command(99, '/stats'))
    expect(sent.filter((call) => call.method === 'sendMessage')).toEqual([])
  })

  describe('/delete', () => {
    const reply = (): unknown => sent.find((call) => call.method === 'sendMessage')?.payload['text']

    it('takes down the post of the id it is given, in upper case, and says so', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete abc234'))
      expect(deleted).toEqual(['ABC234'])
      expect(reply()).toBe(AdminBotText.PostDeleted('ABC234'))
    })

    it.each([[''], ['A B']])('explains the use of the command when the id is %j', async (argument) => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, `/delete ${argument}`.trim()))
      expect(deleted).toEqual([])
      expect(reply()).toBe(AdminBotText.DeleteUsage)
    })

    it.each([
      [{ outcome: DeleteOutcome.AlreadyDeleted }, AdminBotText.PostAlreadyDeleted('ABC234')],
      [{ outcome: DeleteOutcome.NotFound }, AdminBotText.PostNotFound('ABC234')],
      [{ outcome: DeleteOutcome.NotPublished }, AdminBotText.PostNotPublished('ABC234')],
      [
        {
          outcome: DeleteOutcome.Failed,
          failures: [{ channel: { network: Network.Telegram, address: '@a' }, messageId: '1', reason: 'x' }]
        },
        AdminBotText.PostDeleteFailed('ABC234', 1)
      ]
    ] as [DeleteResult, string][])('answers %j', async (result, text) => {
      deletion = () => Promise.resolve(result)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete ABC234'))
      expect(reply()).toBe(text)
    })

    it('apologises and logs when the store fails', async () => {
      deletion = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/delete ABC234'))
      expect(reply()).toBe(AdminBotText.Failed)
      expect(errors).toEqual([expect.objectContaining({ command: 'delete' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/delete ABC234'))
      expect(deleted).toEqual([])
    })
  })

  describe('/pause and /resume', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])

    it('pauses and resumes the schedule and says so', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/pause'))
      await bot.handleUpdate(command(ADMIN, '/resume'))
      expect(switched).toEqual(['pause', 'resume'])
      expect(replies()).toEqual([AdminBotText.Paused, AdminBotText.Resumed])
    })

    it('says the schedule already is in the state asked for', async () => {
      switching = () => Promise.resolve(SwitchOutcome.Unchanged)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/pause'))
      await bot.handleUpdate(command(ADMIN, '/resume'))
      expect(replies()).toEqual([AdminBotText.AlreadyPaused, AdminBotText.AlreadyRunning])
    })

    it('apologises and logs when the store fails', async () => {
      switching = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/pause'))
      expect(replies()).toEqual([AdminBotText.Failed])
      expect(errors).toEqual([expect.objectContaining({ command: 'pause' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/pause'))
      expect(switched).toEqual([])
    })
  })

  describe('/run', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])
    const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

    it('starts a manual run, says so, and answers again with its result when it ends', async () => {
      const result = aRunResult(aSucceededRun(7, 2), PostResultOf.published())
      let finish: (value: RunResult) => void = () => undefined
      starting = () => new Promise<RunResult>((resolve) => (finish = resolve))
      const bot = await botWith({})

      await bot.handleUpdate(command(ADMIN, '/run'))
      expect(triggers).toEqual([RunTrigger.Manual])
      expect(replies()).toEqual([AdminBotText.RunStarted])

      finish(result)
      await settle()
      expect(replies()).toEqual([AdminBotText.RunStarted, formatRunResult(result)])
    })

    it('says a run is already working and starts nothing', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/run'))
      expect(replies()).toEqual([AdminBotText.RunAlreadyWorking])
    })

    it('says and logs a run that could not be recorded', async () => {
      starting = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/run'))
      await settle()
      expect(replies()).toEqual([AdminBotText.RunStarted, AdminBotText.RunNotRecorded])
      expect(errors).toEqual([expect.objectContaining({ command: 'run' })])
    })

    it('logs an end it cannot report', async () => {
      starting = () => Promise.resolve(aRunResult(aSucceededRun(1, 0)))
      const bot = await botWith({})
      let calls = 0
      bot.api.config.use((previous, method, payload, signal) => {
        if (method === 'sendMessage' && ++calls === 2) {
          return Promise.reject(new Error('Telegram is down'))
        }
        return previous(method, payload, signal)
      })
      await bot.handleUpdate(command(ADMIN, '/run'))
      await settle()
      expect(errors).toEqual([expect.objectContaining({ command: 'run' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/run'))
      expect(triggers).toEqual([])
    })
  })

  it('says that a run is being cleared when /delete could not start', async () => {
    deletion = () => undefined
    const bot = await botWith({})
    await bot.handleUpdate(command(ADMIN, '/delete ABC234'))
    expect(sent.find((call) => call.method === 'sendMessage')?.payload['text']).toBe(AdminBotText.DeleteBusy)
  })

  describe('/clear (task 6.17)', () => {
    const notFound = { outcome: ClearOutcome.NotFound, runId: 'run-1' } as const
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])

    it('shows the run to the administrator who asks, and clears nothing', async () => {
      showing = () => Promise.resolve(notFound)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/clear run-1'))
      expect(clearAsked).toEqual([`show ${String(ADMIN)} run-1`])
      expect(replies()).toEqual([AdminBotText.ClearNotFound('run-1')])
    })

    it('clears the run with confirm, in any case of letters', async () => {
      clearing = () => Promise.resolve(notFound)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/clear run-1  Confirm'))
      expect(clearAsked).toEqual([`clear ${String(ADMIN)} run-1`])
      expect(replies()).toEqual([AdminBotText.ClearNotFound('run-1')])
    })

    it.each(['/clear', '/clear run-1 yes', '/clear run-1 confirm now'])(
      'asks for the code and does nothing for %s',
      async (text) => {
        const bot = await botWith({})
        await bot.handleUpdate(command(ADMIN, text))
        expect(clearAsked).toEqual([])
        expect(replies()).toEqual([AdminBotText.ClearUsage])
      }
    )

    it('says that other work goes on when the clearing could not start', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/clear run-1 confirm'))
      expect(replies()).toEqual([AdminBotText.ClearBusy])
    })

    it('says how to try again and logs when the store fails', async () => {
      clearing = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/clear run-1 confirm'))
      await bot.handleUpdate(command(ADMIN, '/clear run-1'))
      expect(replies()).toEqual([AdminBotText.ClearFailed('run-1'), AdminBotText.Failed])
      expect(errors).toEqual([
        expect.objectContaining({ command: 'clear', administratorId: ADMIN, runId: 'run-1' }),
        expect.objectContaining({ command: 'clear' })
      ])
    })

    it('answers a stranger nothing and clears nothing', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/clear run-1 confirm'))
      expect(clearAsked).toEqual([])
      expect(replies()).toEqual([])
    })
  })

  describe('/resend (task 6.12)', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])
    const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
    const published = { ...PostResultOf.published(), failedFixedItems: [] } as ResendResult

    it('sends the post again and answers when it is published, with the count of its items', async () => {
      resending = () => Promise.resolve(published)
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/resend post01'))
      await settle()
      expect(resent).toEqual(['POST01'])
      expect(replies()).toEqual([AdminBotText.ResendPublished('POST01', 2)])
    })

    it('answers each other end of a resend', async () => {
      const bot = await botWith({})
      const ends: [ResendResult, string][] = [
        [
          { ...PostResultOf.rejected('російські літери'), failedFixedItems: [] } as ResendResult,
          AdminBotText.RunRejected('POST01', 'російські літери')
        ],
        [
          {
            ...PostResultOf.notDelivered(),
            failedFixedItems: [{ itemId: 'rate', reason: 'NBU: 503' }]
          } as ResendResult,
          [AdminBotText.ResendNotDelivered('POST01'), AdminBotText.FailedFixedItems('rate (NBU: 503)')].join('\n')
        ],
        [{ outcome: ResendOutcome.NotFound }, AdminBotText.PostNotFound('POST01')],
        [
          { outcome: ResendOutcome.NotComposed, state: PostState.Published },
          AdminBotText.ResendNotComposed('POST01', 'опубліковано')
        ],
        [
          { outcome: ResendOutcome.RestSent, post: { ...PostResultOf.partlyDelivered().post, missed: [] } },
          AdminBotText.ResendRestSent('POST01')
        ],
        [
          { outcome: ResendOutcome.RestSent, post: PostResultOf.partlyDelivered().post },
          [
            'Допис POST01 дійшов не повністю:',
            '-100777: надіслано 1 з 2 повідомлень (Telegram could not be reached for sendMessage (ECONNRESET), tries made: 3)',
            'Надіслати решту — /resend POST01.'
          ].join('\n')
        ]
      ]
      for (const [result] of ends) {
        resending = () => Promise.resolve(result)
        await bot.handleUpdate(command(ADMIN, '/resend POST01'))
        await settle()
      }
      expect(replies()).toEqual(ends.map(([, text]) => text))
    })

    it('asks for one post id', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/resend'))
      await bot.handleUpdate(command(ADMIN, '/resend A B'))
      expect(replies()).toEqual([AdminBotText.ResendUsage, AdminBotText.ResendUsage])
      expect(resent).toEqual([])
    })

    it('says a run or a resend is working and sends nothing', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/resend POST01'))
      expect(replies()).toEqual([AdminBotText.ResendBusy])
    })

    it('says and logs a resend that failed', async () => {
      resending = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/resend POST01'))
      await settle()
      expect(replies()).toEqual([AdminBotText.ResendFailed('POST01')])
      expect(errors).toEqual([expect.objectContaining({ command: 'resend', postId: 'POST01' })])
    })

    it('logs an end it cannot report', async () => {
      resending = () => Promise.resolve(published)
      const bot = await botWith({})
      bot.api.config.use((previous, method, payload, signal) =>
        method === 'sendMessage' ? Promise.reject(new Error('Telegram is down')) : previous(method, payload, signal)
      )
      await bot.handleUpdate(command(ADMIN, '/resend POST01'))
      await settle()
      expect(errors).toEqual([expect.objectContaining({ command: 'resend' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/resend POST01'))
      expect(resent).toEqual([])
    })
  })

  describe('/breakdown', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])

    it('shows the breakdown of the last run, or of the run whose id it is given', async () => {
      breakdown = (runId) =>
        Promise.resolve(
          runId === undefined ? { outcome: BreakdownOutcome.NoRun } : { outcome: BreakdownOutcome.NotFound, runId }
        )
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/breakdown'))
      await bot.handleUpdate(command(ADMIN, '/breakdown  run-7 '))

      expect(breakdownsAsked).toEqual([undefined, 'run-7'])
      expect(replies()).toEqual([AdminBotText.BreakdownNoRun, AdminBotText.BreakdownRunNotFound('run-7')])
    })

    it('explains the counts on /breakdown help, without reading a run (task 6.15)', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/breakdown HELP'))

      expect(breakdownsAsked).toEqual([])
      expect(replies()).toEqual([formatBreakdownHelp(['Фронт і бойові дії'])])
      expect(AdminBotText.Help).toContain('/breakdown help')
    })

    it('apologises and logs when the store fails', async () => {
      breakdown = () => Promise.reject(new Error('the store is down'))
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/breakdown'))
      expect(replies()).toEqual([AdminBotText.Failed])
      expect(errors).toEqual([expect.objectContaining({ command: 'breakdown' })])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN + 1, '/breakdown'))
      expect(breakdownsAsked).toEqual([])
      expect(replies()).toEqual([])
    })
  })

  describe('/feeds (task 8.8)', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])
    const ask = async (...texts: string[]): Promise<unknown[]> => {
      const bot = await botWith({})
      for (const text of texts) {
        await bot.handleUpdate(command(ADMIN, text))
      }
      return replies()
    }

    it('adds, lists and removes a feed', async () => {
      const [added, listed, removed, unknown] = await ask(
        '/feeds add https://sport.nv.ua/rss',
        '/feeds',
        '/feeds remove nv.ua',
        '/feeds remove nv.ua'
      )

      expect(added).toBe(AdminBotText.FeedAdded('nv.ua', 7))
      expect(listed).toContain('pravda.com.ua — з файлу джерел; ще не читали')
      expect(listed).toContain('nv.ua — додана вручну; ще не читали\n  https://sport.nv.ua/rss')
      expect(removed).toBe(AdminBotText.FeedRemoved('nv.ua'))
      expect(unknown).toBe(AdminBotText.FeedUnknown('nv.ua'))
    })

    it('says how to use it, and what it will not add', async () => {
      expect(
        await ask(
          '/feeds add',
          '/feeds drop nv.ua',
          '/feeds add nv.ua/rss',
          '/feeds add https://ukr.net/rss',
          '/feeds add https://pravda.com.ua/other',
          '/feeds remove pravda.com.ua'
        )
      ).toEqual([
        AdminBotText.FeedsUsage,
        AdminBotText.FeedsUsage,
        AdminBotText.FeedsUsage,
        AdminBotText.FeedRefused('ukr.net'),
        AdminBotText.FeedInFile('pravda.com.ua'),
        AdminBotText.FeedInFile('pravda.com.ua')
      ])
    })

    it.each([
      [
        'what it found',
        () => Promise.resolve({ searched: 3, found: ['nv.ua'] }),
        AdminBotText.FeedSearchDone(3, 'nv.ua')
      ],
      ['that one is working', () => Promise.resolve(undefined), AdminBotText.FeedSearchBusy],
      ['that it failed', () => Promise.reject(new Error('the store is down')), AdminBotText.Failed]
    ])('starts a search on /feeds find and then says %s', async (_what, search, text) => {
      feedSearch = search
      await ask('/feeds find')
      await new Promise((resolve) => setImmediate(resolve))

      expect(replies()).toEqual([AdminBotText.FeedSearchStarted, text])
    })
  })

  describe('/sources and /source', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])
    const ask = async (...texts: string[]): Promise<unknown[]> => {
      const bot = await botWith({})
      for (const text of texts) {
        await bot.handleUpdate(command(ADMIN, text))
      }
      return replies()
    }

    it('lists the sources with their state and where it comes from', async () => {
      sourceSwitches.switches.set('rss', true)
      expect(await ask('/sources')).toEqual([
        [
          AdminBotText.SourcesTitle,
          'tavily (tavily) — увімкнено з файлу джерел',
          'rss (tavily) — увімкнено в адмін-боті',
          '',
          AdminBotText.SourcesUsage
        ].join('\n')
      ])
    })

    it('switches a source off and on over the file, stores the switch, and says when nothing changes', async () => {
      expect(await ask('/source off tavily', '/source OFF Tavily', '/source on rss')).toEqual([
        AdminBotText.SourceSwitched('tavily', 'вимкнено'),
        AdminBotText.SourceAlreadySwitched('tavily', 'вимкнено'),
        AdminBotText.SourceSwitched('rss', 'увімкнено')
      ])
      expect([...sourceSwitches.switches]).toEqual([
        ['tavily', false],
        ['rss', true]
      ])
    })

    it("brings the file's state back with reset", async () => {
      sourceSwitches.switches.set('tavily', false)
      expect(await ask('/source reset tavily', '/source reset tavily')).toEqual([
        AdminBotText.SourceReset('tavily', 'увімкнено'),
        AdminBotText.SourceAlreadyFromFile('tavily', 'увімкнено')
      ])
      expect(sourceSwitches.switches.size).toBe(0)
    })

    it('names the known sources for an unknown id, and shows the usage for a wrong command', async () => {
      expect(
        await ask(
          '/source off bing',
          '/source reset bing',
          '/source',
          '/source off',
          '/source up tavily',
          '/source off tavily rss'
        )
      ).toEqual([
        AdminBotText.SourceUnknown('bing', 'tavily, rss'),
        AdminBotText.SourceUnknown('bing', 'tavily, rss'),
        AdminBotText.SourceUsage,
        AdminBotText.SourceUsage,
        AdminBotText.SourceUsage,
        AdminBotText.SourceUsage
      ])
      expect(sourceSwitches.switches.size).toBe(0)
    })

    it('apologises and logs when the store fails', async () => {
      sourceSwitches.down = true
      expect(await ask('/sources', '/source off tavily')).toEqual([AdminBotText.Failed, AdminBotText.Failed])
      expect(errors).toEqual([
        expect.objectContaining({ command: 'sources' }),
        expect.objectContaining({ command: 'source' })
      ])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN + 1, '/source off tavily'))
      expect(replies()).toEqual([])
      expect(sourceSwitches.switches.size).toBe(0)
    })
  })

  describe('/schedule', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])

    it('shows the times of the environment file, and that the schedule runs', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule'))
      expect(replies()).toEqual([
        [
          'Час пошуку за розкладом (київський час): 07:00, 16:00.',
          'Час — із файлу середовища (SEARCH_SCHEDULE).',
          'Пошук за розкладом працює.',
          AdminBotText.ScheduleUsage
        ].join('\n')
      ])
    })

    it('shows the times set in the admin bot, and that the schedule is paused', async () => {
      storedTimes.times = ['09:30']
      paused = true
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule'))
      expect(replies()).toEqual([
        [
          'Час пошуку за розкладом (київський час): 09:30.',
          AdminBotText.ScheduleFromAdminBot,
          AdminBotText.SchedulePaused,
          AdminBotText.ScheduleUsage
        ].join('\n')
      ])
    })

    it('sets new times, stores and arms them, and says so', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule 16:30, 08:15'))
      expect(storedTimes.times).toEqual(['08:15', '16:30'])
      expect(armedTimes.armed).toEqual([['08:15', '16:30']])
      expect(replies()).toEqual([
        'Новий час пошуку (київський час): 08:15, 16:30. Діє одразу; запуск, що вже триває, завершиться.'
      ])
    })

    it('reminds that the schedule is paused when it sets new times', async () => {
      paused = true
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule 08:15'))
      expect(replies()).toEqual([[AdminBotText.ScheduleSet('08:15'), AdminBotText.SchedulePaused].join('\n')])
    })

    it('changes nothing and says why when a time is wrong', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule 07:00,25:00'))
      await bot.handleUpdate(command(ADMIN, '/schedule ,'))
      await bot.handleUpdate(command(ADMIN, `/schedule ${'x'.repeat(100)}`))
      expect(storedTimes.times).toBeUndefined()
      expect(armedTimes.armed).toEqual([])
      expect(replies()).toEqual([
        'Час не змінено: «25:00» — не час доби у форматі ГГ:ХХ. Приклад: /schedule 07:00,16:00.',
        AdminBotText.ScheduleNoTimes,
        AdminBotText.ScheduleWrongTime('x'.repeat(20))
      ])
    })

    it('brings the times of the environment file back with reset', async () => {
      storedTimes.times = ['09:30']
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule RESET'))
      await bot.handleUpdate(command(ADMIN, '/schedule reset'))
      expect(storedTimes.times).toBeUndefined()
      expect(armedTimes.armed).toEqual([
        ['07:00', '16:00'],
        ['07:00', '16:00']
      ])
      expect(replies()).toEqual([
        'Час пошуку знову з файлу середовища: 07:00, 16:00.',
        'Час пошуку й так із файлу середовища: 07:00, 16:00.'
      ])
    })

    it('apologises and logs when the store fails', async () => {
      storedTimes.down = true
      const bot = await botWith({})
      await bot.handleUpdate(command(ADMIN, '/schedule 08:00'))
      expect(replies()).toEqual([AdminBotText.Failed])
      expect(errors).toEqual([expect.objectContaining({ command: 'schedule' })])
      expect(armedTimes.armed).toEqual([])
    })

    it('does nothing for a stranger', async () => {
      const bot = await botWith({})
      await bot.handleUpdate(command(99, '/schedule 08:00'))
      expect(replies()).toEqual([])
      expect(storedTimes.times).toBeUndefined()
    })
  })

  describe('/outlets and /outlet', () => {
    const replies = (): unknown[] =>
      sent.filter((call) => call.method === 'sendMessage').map((call) => call.payload['text'])
    const ask = async (...texts: string[]): Promise<unknown[]> => {
      const bot = await botWith({})
      for (const text of texts) {
        await bot.handleUpdate(command(ADMIN, text))
      }
      return replies()
    }

    it('lists the outlets the runs found, the most kept first, with their state, topics and feed', async () => {
      outletStore.outlets.set('nv.ua', anOutlet('nv.ua', { keptRuns: 3, state: 'off' }))
      outletStore.outlets.set('suspilne.media', anOutlet('suspilne.media', { keptRuns: 1, feedMissing: 'refused' }))
      outletStore.outlets.set(
        'pravda.com.ua',
        anOutlet('pravda.com.ua', {
          keptRuns: 5,
          topics: ['economy', 'local/cities'],
          feedUrl: 'https://pravda.com.ua/rss'
        })
      )
      expect(await ask('/outlets')).toEqual([
        [
          AdminBotText.OutletsTitle,
          AdminBotText.OutletLine(
            'pravda.com.ua',
            'використовується',
            5,
            'economy, local/cities',
            AdminBotText.OutletHasFeed
          ),
          AdminBotText.OutletLine('nv.ua', 'вимкнено', 3, 'economy', AdminBotText.OutletNoFeed),
          AdminBotText.OutletLine('suspilne.media', 'використовується', 1, 'economy', AdminBotText.OutletFeedRefused),
          '',
          AdminBotText.OutletsUsage
        ].join('\n')
      ])
    })

    it('says when the runs found no outlet yet', async () => {
      expect(await ask('/outlets')).toEqual([AdminBotText.NoOutlets])
    })

    it('switches an outlet off and on, its www form taken as the outlet, and says when nothing changes', async () => {
      outletStore.outlets.set('nv.ua', anOutlet('nv.ua'))
      expect(await ask('/outlet off www.NV.ua', '/outlet off nv.ua', '/outlet on nv.ua')).toEqual([
        AdminBotText.OutletSwitched('nv.ua', 'вимкнено'),
        AdminBotText.OutletAlreadySwitched('nv.ua', 'вимкнено'),
        AdminBotText.OutletSwitched('nv.ua', 'використовується')
      ])
      expect(outletStore.outlets.get('nv.ua')?.state).toBe('active')
    })

    it('names an outlet it does not know, and shows the usage for a wrong command', async () => {
      expect(
        await ask('/outlet off bbc.com', '/outlet', '/outlet off', '/outlet up nv.ua', '/outlet off nv.ua x')
      ).toEqual([
        AdminBotText.OutletUnknown('bbc.com'),
        AdminBotText.OutletUsage,
        AdminBotText.OutletUsage,
        AdminBotText.OutletUsage,
        AdminBotText.OutletUsage
      ])
    })

    it('apologises and logs when the store fails', async () => {
      outletStore.down = true
      expect(await ask('/outlets', '/outlet off nv.ua')).toEqual([AdminBotText.Failed, AdminBotText.Failed])
      expect(errors).toEqual([
        expect.objectContaining({ command: 'outlets' }),
        expect.objectContaining({ command: 'outlet' })
      ])
    })
  })

  it('lists the commands in /help', async () => {
    const bot = await botWith({})
    await bot.handleUpdate(command(ADMIN, '/help'))
    const help = String(sent.find((call) => call.method === 'sendMessage')?.payload['text'])
    for (const name of [
      '/pause',
      '/resume',
      '/run',
      '/schedule',
      '/schedule reset',
      '/breakdown',
      '/sources',
      '/source off',
      '/outlets',
      '/outlet off'
    ]) {
      expect(help).toContain(name)
    }
  })
})
