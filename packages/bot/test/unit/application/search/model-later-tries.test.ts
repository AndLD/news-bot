import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { LanguageModelUnavailable } from '../../../../src/application/errors/language-model-unavailable'
import {
  MODEL_LATER_WAITS_MS,
  ModelLaterTries,
  type ModelLaterTriesSettings,
  ModelStage
} from '../../../../src/application/search/model-later-tries'

const MINUTE_MS = 60_000
const START = new Date('2026-12-10T14:00:00Z')

describe('ModelLaterTries (I-35)', () => {
  let now: number
  let sleeps: number[]
  const log = { warn: jest.fn() }
  const clock = { now: (): Date => new Date(now) }
  const triesOf = (settings: Partial<ModelLaterTriesSettings> = {}): ModelLaterTries =>
    new ModelLaterTries(
      {
        waitsMs: MODEL_LATER_WAITS_MS,
        sleep: (ms) => {
          sleeps.push(ms)
          now += ms
          return Promise.resolve()
        },
        ...settings
      },
      clock,
      log,
      'run-1',
      START
    )
  /** Work that fails with `failures` in order, then answers `answer`. */
  const failingFirst = (...failures: Error[]): jest.Mock<Promise<string>> =>
    jest.fn(() => {
      const failure = failures.shift()
      return failure === undefined ? Promise.resolve('answer') : Promise.reject(failure)
    })
  const unavailable = (): LanguageModelUnavailable =>
    new LanguageModelUnavailable('Gemini answered with status 503, tries made: 5')

  beforeEach(() => {
    now = START.getTime() + 5 * MINUTE_MS
    sleeps = []
    log.warn.mockClear()
  })

  it('waits 10 and then 15 minutes, so the stage is tried about 10 and 25 minutes after it failed', () => {
    expect(MODEL_LATER_WAITS_MS).toEqual([10 * MINUTE_MS, 15 * MINUTE_MS])
  })

  it('answers at once when the model answers, with no wait', async () => {
    const work = failingFirst()

    await expect(triesOf().run(ModelStage.Selection, work)).resolves.toBe('answer')
    expect(sleeps).toEqual([])
  })

  it('tries a stage again after each wait while no model is available, and logs each later try', async () => {
    const work = failingFirst(unavailable(), unavailable())

    await expect(triesOf().run(ModelStage.Selection, work)).resolves.toBe('answer')

    expect(work).toHaveBeenCalledTimes(3)
    expect(sleeps).toEqual([10 * MINUTE_MS, 15 * MINUTE_MS])
    expect(log.warn).toHaveBeenNthCalledWith(
      1,
      {
        runId: 'run-1',
        stage: ModelStage.Selection,
        waitMinutes: 10,
        laterTry: 1,
        reason: 'Gemini answered with status 503, tries made: 5'
      },
      'no language model is available, the stage is tried again later'
    )
    expect(log.warn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ waitMinutes: 15, laterTry: 2 }),
      expect.any(String)
    )
  })

  it('shares the waits among the stages of a run', async () => {
    const tries = triesOf()
    await tries.run(ModelStage.Selection, failingFirst(unavailable()))

    await expect(tries.run(ModelStage.Deduplication, failingFirst(unavailable(), unavailable()))).rejects.toThrow(
      'Gemini answered with status 503, tries made: 5, later tries made: 2'
    )
    expect(sleeps).toEqual([10 * MINUTE_MS, 15 * MINUTE_MS])
  })

  it('fails with LanguageModelUnavailable, naming the later tries, when the waits are spent', async () => {
    const failure = triesOf()
      .run(ModelStage.Selection, failingFirst(unavailable(), unavailable(), unavailable()))
      .catch((error: unknown) => error)

    const error = await failure
    expect(error).toBeInstanceOf(LanguageModelUnavailable)
    expect((error as Error).message).toBe(
      'the language model failed: Gemini answered with status 503, tries made: 5, later tries made: 2'
    )
  })

  it('fails at once with the first failure when there are no waits', async () => {
    const failure = unavailable()

    await expect(triesOf({ waitsMs: [] }).run(ModelStage.Selection, failingFirst(failure))).rejects.toBe(failure)
    expect(sleeps).toEqual([])
  })

  it('makes no later try that would start at or after the next scheduled run, which keeps the run inside its slot', async () => {
    const nextRunAfter = jest.fn(() => new Date(START.getTime() + 30 * MINUTE_MS))
    const work = failingFirst(unavailable(), unavailable())

    await expect(triesOf({ nextRunAfter }).run(ModelStage.Selection, work)).rejects.toThrow('later tries made: 1')

    // 5 + 10 = 15 minutes is before the next run at 30; 15 + 15 = 30 is not
    expect(sleeps).toEqual([10 * MINUTE_MS])
    expect(nextRunAfter).toHaveBeenCalledWith(START)
  })

  it('tries later when there is no next scheduled run', async () => {
    const work = failingFirst(unavailable())

    await expect(triesOf({ nextRunAfter: () => undefined }).run(ModelStage.Selection, work)).resolves.toBe('answer')
  })

  it('makes no later try and logs nothing without settings', async () => {
    const failure = unavailable()
    const tries = new ModelLaterTries(undefined, clock, undefined, 'run-1', START)

    await expect(tries.run(ModelStage.Selection, failingFirst(failure))).rejects.toBe(failure)
  })

  it('passes any other failure through at once', async () => {
    const failure = new LanguageModelFailed('Gemini answered with status 400')

    await expect(triesOf().run(ModelStage.Deduplication, failingFirst(failure))).rejects.toBe(failure)
    expect(sleeps).toEqual([])
  })

  it('fails the stage when the wait is cut short by the stop of the bot', async () => {
    const stopped = new Error('the bot stopped')

    await expect(
      triesOf({ sleep: () => Promise.reject(stopped) }).run(ModelStage.Selection, failingFirst(unavailable()))
    ).rejects.toBe(stopped)
  })
})
