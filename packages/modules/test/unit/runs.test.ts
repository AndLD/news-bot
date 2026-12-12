import { runsQueue, stageQueue } from '@news-bot/contracts'
import {
  RUN_STATE,
  RUN_TRIGGER,
  type DeadLetter,
  type Delivery,
  type JobQueue,
  type QueueDefinition,
  type RunState,
  type Schedule,
  type SendOptions,
  STAGE,
  SecretRefused,
  SKIP_REASON,
  STAGE_STATE
} from '@news-bot/kernel'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots } from '../../src/bots/index.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { DestinationTokens } from '../../src/bots/application/destination-tokens.js'
import { scheduleJobsOf } from '../../src/bots/domain/schedule.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { MissingSecretKeys } from '../../src/secrets/index.js'
import { RUN_FAILURE, Runs, runSettingsOf, type StoredRun } from '../../src/runs/index.js'
import type { RunRepository, StartRequest, StartOutcome } from '../../src/runs/application/run-repository.js'
import { failedInARow, WAITING_STAGES, type StageRecord } from '../../src/runs/domain/run-flow.js'
import { nextTimeWindow } from '../../src/runs/domain/time-window.js'
import { RunStartConsumer } from '../../src/runs/interfaces/run-start.consumer.js'
import { RunsController } from '../../src/runs/interfaces/runs.controller.js'
import { MemoryBots } from '../support/memory-bots.js'
import { MemoryTokens } from '../support/memory-tokens.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const HOUR = 60 * 60 * 1000

/** A queue that keeps what was scheduled and sent, as the tests read it, and runs the rest in memory. */
class RecordingQueue implements JobQueue {
  readonly schedules = new Map<string, { schedule: Schedule; payload: unknown }>()
  readonly sent: { queue: string; payload: unknown; id: string }[] = []
  private readonly inner = new InMemoryJobQueue()

  schedule<Payload>(_queue: QueueDefinition<Payload>, id: string, schedule: Schedule, payload: Payload): Promise<void> {
    this.schedules.set(id, { schedule, payload })
    return Promise.resolve()
  }

  unschedule(_queue: QueueDefinition<unknown>, id: string): Promise<void> {
    this.schedules.delete(id)
    return Promise.resolve()
  }

  scheduleIds(): Promise<string[]> {
    return Promise.resolve([...this.schedules.keys()])
  }

  send<Payload>(queue: QueueDefinition<Payload>, payload: Payload, options: SendOptions): Promise<void> {
    this.sent.push({ queue: queue.name, payload, id: options.id })
    return this.inner.send(queue, payload, options)
  }

  consume<Payload>(
    queue: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>
  ): Promise<void> {
    return this.inner.consume(queue, handle)
  }

  runPending(): Promise<void> {
    return this.inner.runPending()
  }

  deadLetters(): Promise<DeadLetter[]> {
    return Promise.resolve([])
  }

  isReachable(): Promise<boolean> {
    return Promise.resolve(true)
  }

  close(): Promise<void> {
    return Promise.resolve()
  }
}

/** The runs in memory: the rules of the start's transaction without its locks, which the integration tests hold. */
class MemoryRuns implements RunRepository {
  readonly runs = new Map<string, StoredRun>()
  outcome: 'start' | 'limit' = 'start'

  start(request: StartRequest): Promise<StartOutcome> {
    const run: StoredRun = {
      id: request.runId,
      botId: request.botId,
      userId: ANN.id,
      botVersion: 1,
      trigger: request.trigger,
      state: this.outcome === 'start' ? RUN_STATE.Queued : RUN_STATE.Skipped,
      ...(this.outcome === 'start' ? { timeWindow: request.windowOf(null, 24) } : { skipReason: SKIP_REASON.Limit }),
      stages: WAITING_STAGES,
      createdAt: request.at,
      updatedAt: request.at
    }
    this.runs.set(run.id, run)
    return Promise.resolve(this.outcome === 'start' ? { run } : { refused: RUN_FAILURE.Limit, run })
  }

  find(runId: string): Promise<StoredRun | null> {
    return Promise.resolve(this.runs.get(runId) ?? null)
  }

  list(botId: string): Promise<StoredRun[]> {
    return Promise.resolve([...this.runs.values()].filter((run) => run.botId === botId))
  }

  move(
    runId: string,
    change: {
      from: readonly RunState[]
      to: RunState
      stage: 'search' | 'writing' | 'publishing'
      record: StageRecord
      at: Date
    }
  ): Promise<StoredRun | null> {
    const run = this.runs.get(runId)
    if (!run || !change.from.includes(run.state)) return Promise.resolve(null)
    const moved = {
      ...run,
      state: change.to,
      stages: { ...run.stages, [change.stage]: change.record },
      updatedAt: change.at
    }
    this.runs.set(runId, moved)
    return Promise.resolve(moved)
  }

  newestScheduledStates(botId: string, count: number): Promise<RunState[]> {
    return Promise.resolve(
      [...this.runs.values()]
        .filter((run) => run.botId === botId && run.trigger === RUN_TRIGGER.Scheduled)
        .reverse()
        .slice(0, count)
        .map((run) => run.state)
    )
  }
}

/** A bot of Ann's, its bots facade over memory, and the queue it schedules in. */
async function oneBot(): Promise<{ bots: Bots; queue: RecordingQueue; store: MemoryBots }> {
  const queue = new RecordingQueue()
  const store = new MemoryBots()
  const bots = new Bots(store, new BotSchedules(queue), clock, () => BOT_ID)
  await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
  return { bots, queue, store }
}

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

describe('a runner with no key pair of the secrets', () => {
  it('refuses every secret, and serves the rest', () => {
    const cipher = new MissingSecretKeys()

    expect(() => cipher.decrypt()).toThrow('no key pair of the secrets is configured')
    expect(() => cipher.encrypt()).toThrow(SecretRefused)
    expect(cipher.keyIdOf()).toBe('')
  })
})

describe('the time window of a run', () => {
  const start = new Date('2026-12-12T07:00:00Z')

  it('starts where the last finished run ended, never further back than the look-back limit, and never after its start', () => {
    expect(nextTimeWindow(null, start, 24)).toEqual({ from: new Date(start.getTime() - 24 * HOUR), to: start })
    expect(nextTimeWindow(new Date(start.getTime() - 9 * HOUR), start, 24).from).toEqual(
      new Date(start.getTime() - 9 * HOUR)
    )
    expect(nextTimeWindow(new Date(start.getTime() - 30 * HOUR), start, 24).from).toEqual(
      new Date(start.getTime() - 24 * HOUR)
    )
    expect(nextTimeWindow(new Date(start.getTime() + HOUR), start, 24)).toEqual({ from: start, to: start })
  })

  it('pauses a bot after its scheduled runs failed in a row, not before', () => {
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Failed, RUN_STATE.Failed], 3)).toBe(true)
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Published, RUN_STATE.Failed], 3)).toBe(false)
    expect(failedInARow([RUN_STATE.Failed, RUN_STATE.Failed], 3)).toBe(false)
  })

  it('reads its numbers from the environment', () => {
    expect(runSettingsOf({ RUNS_PER_24_HOURS: 5, PAUSE_AFTER_FAILED_RUNS: 3 })).toEqual({
      limit: 5,
      pauseAfterFailures: 3
    })
  })
})

describe("a bot's schedule in the queue", () => {
  it('is a repeated job per time of day, in its time zone, starting a scheduled run of the bot', async () => {
    const { queue } = await oneBot()

    expect(scheduleJobsOf('bot', ['07:00', '16:30'])).toEqual([
      { id: 'bot@0700', cron: '0 7 * * *' },
      { id: 'bot@1630', cron: '30 16 * * *' }
    ])
    expect([...queue.schedules]).toEqual([
      [
        `${BOT_ID}@0700`,
        { schedule: { cron: '0 7 * * *', timeZone: 'Europe/Kyiv' }, payload: { botId: BOT_ID, trigger: 'scheduled' } }
      ],
      [
        `${BOT_ID}@1600`,
        { schedule: { cron: '0 16 * * *', timeZone: 'Europe/Kyiv' }, payload: { botId: BOT_ID, trigger: 'scheduled' } }
      ]
    ])
  })

  it('follows a save, a pause, a resume and a deletion, and is rebuilt from the store', async () => {
    const { bots, queue, store } = await oneBot()
    const configuration = { ...ownerConfiguration, schedule: { times: ['08:15'] } }

    await bots.update(ANN, BOT_ID, { name: 'News', version: 1, configuration })
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    expect(await bots.pause(ANN, BOT_ID)).toMatchObject({ ok: true, value: { state: 'paused', pauseReason: 'user' } })
    expect(queue.schedules.size).toBe(0)
    expect(await bots.resume(ANN, BOT_ID)).toMatchObject({ ok: true, value: { state: 'active' } })
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    await bots.pauseForFailures(BOT_ID)
    expect((await store.find(ANN.id, BOT_ID))?.pauseReason).toBe('failures')
    expect(queue.schedules.size).toBe(0)
    await bots.resume(ANN, BOT_ID)
    await queue.unschedule(runsQueue(), `${BOT_ID}@0815`)
    await queue.schedule(
      runsQueue(),
      'gone@0700',
      { cron: '0 7 * * *', timeZone: 'UTC' },
      { botId: 'gone', trigger: 'scheduled' }
    )
    await bots.reconcileSchedules()
    expect([...queue.schedules.keys()]).toEqual([`${BOT_ID}@0815`])
    expect(await bots.configurationOf(BOT_ID, 2)).toEqual(configuration)
    expect(await bots.pause({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.pause(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    await bots.delete(ANN, BOT_ID)
    expect(queue.schedules.size).toBe(0)
  })

  it('is paused and resumed by its routes', async () => {
    const { bots } = await oneBot()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), null, { isAccepted: () => Promise.resolve(true) }, clock)
    )

    expect(await controller.pause(ANN, BOT_ID)).toMatchObject({ state: 'paused', pauseReason: 'user' })
    expect(await controller.resume(ANN, BOT_ID)).not.toHaveProperty('pauseReason')
  })
})

describe('the runs', () => {
  async function setUp(): Promise<{ runs: Runs; repository: MemoryRuns; queue: RecordingQueue; store: MemoryBots }> {
    const { bots, queue, store } = await oneBot()
    const repository = new MemoryRuns()
    return {
      runs: new Runs(repository, bots, queue, clock, newId, { limit: 5, pauseAfterFailures: 3 }),
      repository,
      queue,
      store
    }
  }

  it('start a run now with its window, and send its search to the queue of its stage', async () => {
    const { runs, queue } = await setUp()

    const started = await runs.runNow(ANN, BOT_ID)

    expect(started).toMatchObject({ ok: true, value: { state: 'queued', trigger: 'manual', timeWindow: { to: at } } })
    const run = started.ok ? started.value : null
    expect(queue.sent).toEqual([
      { queue: stageQueue(STAGE.Search).name, payload: { runId: run?.id }, id: `${String(run?.id)}-search` }
    ])
    expect(await runs.runNow({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect((await runs.list(ANN, BOT_ID)).ok).toBe(true)
    expect(await runs.list({ ...ANN, id: 'bob' }, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
  })

  it('send nothing for a run refused at its start', async () => {
    const { runs, repository, queue } = await setUp()
    repository.outcome = 'limit'

    expect(await runs.runNow(ANN, BOT_ID)).toEqual({ ok: false, error: 'limit' })
    await runs.startScheduled(BOT_ID)
    expect(queue.sent).toEqual([])
  })

  it('move a run through its stages, each once, and end it in a state its last stage may end it in', async () => {
    const { runs, repository, queue } = await setUp()
    await runs.startScheduled(BOT_ID)
    const [{ id } = { id: '' }] = [...repository.runs.values()]

    expect(await runs.begin(id, STAGE.Writing)).toBeNull()
    expect((await runs.begin(id, STAGE.Search))?.stages.search).toEqual({
      state: 'running',
      attempts: 1,
      startedAt: at.toISOString()
    })
    expect((await runs.begin(id, STAGE.Search))?.stages.search.attempts).toBe(2)
    expect(await runs.complete(id, STAGE.Search)).toBe(true)
    expect(await runs.begin(id, STAGE.Search)).toBeNull()
    expect(queue.sent.map((job) => job.id)).toEqual([`${id}-search`, `${id}-writing`])
    expect(await runs.begin(id, STAGE.Writing)).toMatchObject({ state: 'writing' })
    await runs.complete(id, STAGE.Writing)
    await runs.begin(id, STAGE.Publishing)
    await expect(runs.complete(id, STAGE.Publishing)).rejects.toThrow(
      'The publishing stage ends a run in published or not_delivered'
    )
    expect(await runs.complete(id, STAGE.Publishing, RUN_STATE.Published)).toBe(true)
    expect(await runs.complete(id, STAGE.Publishing, RUN_STATE.Published)).toBe(false)
    expect(repository.runs.get(id)).toMatchObject({
      state: 'published',
      stages: { publishing: { state: STAGE_STATE.Done } }
    })
    expect(await runs.begin('missing', STAGE.Search)).toBeNull()
    expect(await runs.complete('missing', STAGE.Search)).toBe(false)
  })

  it('end a run that the writing rejects, and fail one with the stage and its reason', async () => {
    const { runs, repository } = await setUp()
    await runs.runNow(ANN, BOT_ID)
    await runs.runNow(ANN, BOT_ID)
    const [first, second] = [...repository.runs.keys()]

    await runs.begin(String(first), STAGE.Search)
    await runs.complete(String(first), STAGE.Search)
    await runs.begin(String(first), STAGE.Writing)
    await runs.complete(String(first), STAGE.Writing, RUN_STATE.Rejected)
    await runs.begin(String(second), STAGE.Search)
    await runs.fail(String(second), STAGE.Search, 'Tavily refused the key')

    expect(repository.runs.get(String(first))?.state).toBe('rejected')
    expect(repository.runs.get(String(second))).toMatchObject({
      state: 'failed',
      stages: { search: { state: 'failed', error: 'Tavily refused the key' } }
    })
    await runs.fail('missing', STAGE.Search, 'gone')
  })

  it('pause a bot whose scheduled runs failed three times in a row', async () => {
    const { runs, repository, store, queue } = await setUp()

    for (let run = 1; run <= 3; run += 1) {
      await runs.startScheduled(BOT_ID)
      const id = [...repository.runs.keys()].at(-1) ?? ''
      await runs.begin(id, STAGE.Search)
      expect((await store.find(ANN.id, BOT_ID))?.state).toBe('active')
      await runs.fail(id, STAGE.Search, 'the search failed')
    }

    expect(await store.find(ANN.id, BOT_ID)).toMatchObject({ state: 'paused', pauseReason: 'failures' })
    expect(queue.schedules.size).toBe(0)
  })

  it('answer their routes, with the code of a refusal', async () => {
    const { runs, repository } = await setUp()
    const controller = new RunsController(runs)

    expect(await controller.start(ANN, BOT_ID)).toMatchObject({ state: 'queued', timeWindow: { to: at.toISOString() } })
    expect((await controller.list(ANN, BOT_ID)).runs).toHaveLength(1)
    await expect(controller.list(ANN, 'other')).rejects.toMatchObject({ status: 404 })
    repository.outcome = 'limit'
    await expect(controller.start(ANN, BOT_ID)).rejects.toMatchObject({ status: 429, response: { code: 'run_limit' } })
    expect((await controller.list(ANN, BOT_ID)).runs.map((run) => [run.state, run.timeWindow === undefined])).toEqual([
      ['queued', false],
      ['skipped', true]
    ])
    const refusals = new RunsController({
      runNow: () => Promise.resolve({ ok: false, error: 'running' })
    } as unknown as Runs)
    await expect(refusals.start(ANN, BOT_ID)).rejects.toMatchObject({
      status: 409,
      response: { code: 'run_in_progress' }
    })
    const paused = new RunsController({
      runNow: () => Promise.resolve({ ok: false, error: 'paused' })
    } as unknown as Runs)
    await expect(paused.start(ANN, BOT_ID)).rejects.toMatchObject({ status: 409, response: { code: 'bot_paused' } })
  })

  it("start on a schedule's tick, consumed by the runner", async () => {
    const { runs, repository, queue } = await setUp()
    await new RunStartConsumer(queue, runs).onApplicationBootstrap()

    await queue.send(runsQueue(), { botId: BOT_ID, trigger: RUN_TRIGGER.Scheduled }, { id: 'tick' })
    await queue.runPending()

    expect([...repository.runs.values()]).toEqual([expect.objectContaining({ trigger: 'scheduled', state: 'queued' })])
  })
})
