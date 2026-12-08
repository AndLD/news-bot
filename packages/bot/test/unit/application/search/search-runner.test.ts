import { PublishOutcome, type PostResult } from '../../../../src/application/post/publish-run-post'
import { ResendOutcome, type ResendResult } from '../../../../src/application/post/resend-post'
import { SearchRunner } from '../../../../src/application/search/search-runner'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import type { FinishedSearchRun } from '../../../../src/domain/search-run'
import { aFilledFixedItem } from '../../../support/builders/fixed-item'
import { aFailedRun, aSucceededRun, PostResultOf } from '../../../support/builders/run-result'

class RecordingLog {
  readonly lines: { level: string; message: string }[] = []
  info(_fields: object, message: string): void {
    this.lines.push({ level: 'info', message })
  }
  warn(_fields: object, message: string): void {
    this.lines.push({ level: 'warn', message })
  }
  error(_fields: object, message: string): void {
    this.lines.push({ level: 'error', message })
  }
}

function runnerOf(
  run: (trigger: RunTrigger) => Promise<FinishedSearchRun>,
  post: () => Promise<PostResult> = () => Promise.resolve(PostResultOf.published()),
  resent: () => Promise<ResendResult> = () => Promise.resolve({ outcome: ResendOutcome.NotFound })
): {
  runner: SearchRunner
  log: RecordingLog
  publish: jest.Mock
  resend: jest.Mock
  scheduledRuns: { finished: jest.Mock; interrupted: jest.Mock }
} {
  const scheduledRuns = {
    finished: jest.fn(() => Promise.resolve()),
    interrupted: jest.fn(() => Promise.resolve())
  }
  const log = new RecordingLog()
  const publish = jest.fn(post)
  const resend = jest.fn(resent)
  return {
    runner: new SearchRunner({
      runSearch: { run },
      publishRunPost: { publish },
      resendPost: { resend },
      scheduledRuns,
      log
    }),
    scheduledRuns,
    log,
    publish,
    resend
  }
}

describe('the search runner', () => {
  it('runs a search with its trigger and publishes the post of a run that took news', async () => {
    const run = jest.fn(() => Promise.resolve(aSucceededRun(5, 2)))
    const { runner, publish, log } = runnerOf(run)

    const result = await runner.start(RunTrigger.Manual)

    expect(run).toHaveBeenCalledWith(RunTrigger.Manual)
    expect(publish).toHaveBeenCalledWith('run-1', undefined)
    expect(result).toEqual({ run: aSucceededRun(5, 2), post: PostResultOf.published() })
    expect(log.lines).toEqual([{ level: 'info', message: 'a post was published' }])
  })

  it('gives the post the fixed items the run filled (task 8.6)', async () => {
    const run = { ...aSucceededRun(5, 2), fixedItems: [aFilledFixedItem()] }
    const { runner, publish } = runnerOf(() => Promise.resolve(run))

    await runner.start(RunTrigger.Manual)

    expect(publish).toHaveBeenCalledWith('run-1', [aFilledFixedItem()])
  })

  it('publishes nothing for a run that took no news', async () => {
    const { runner, publish } = runnerOf(() => Promise.resolve(aSucceededRun(4, 0)))

    expect(await runner.start(RunTrigger.Scheduled)).toEqual({ run: aSucceededRun(4, 0), post: PostResultOf.noPost() })
    expect(publish).not.toHaveBeenCalled()
  })

  it('logs a failed run and publishes nothing', async () => {
    const { runner, publish, log } = runnerOf(() => Promise.resolve(aFailedRun('Tavily: 503')))

    expect((await runner.start(RunTrigger.Scheduled))?.post).toEqual(PostResultOf.noPost())
    expect(publish).not.toHaveBeenCalled()
    expect(log.lines).toEqual([{ level: 'error', message: 'a search run failed' }])
  })

  it.each([
    [PostResultOf.rejected('wrong language'), { level: 'warn', message: 'a post was rejected' }],
    [PostResultOf.notDelivered(), { level: 'error', message: 'a post reached no channel' }]
  ])('logs what became of the post: %j', async (post, line) => {
    const { runner, log } = runnerOf(
      () => Promise.resolve(aSucceededRun(3, 3)),
      () => Promise.resolve(post)
    )
    await runner.start(RunTrigger.Scheduled)
    expect(log.lines).toEqual([line])
  })

  it("warns when the post goes without the model's emoji, highlights and summary, then logs what became of it", async () => {
    const { runner, log } = runnerOf(
      () => Promise.resolve(aSucceededRun(3, 3)),
      () => Promise.resolve({ ...PostResultOf.published(), writingProblem: 'the language model failed: overloaded' })
    )
    await runner.start(RunTrigger.Scheduled)
    expect(log.lines).toEqual([
      { level: 'warn', message: "a post goes without the language model's emoji, highlights and summary" },
      { level: 'info', message: 'a post was published' }
    ])
  })

  it('warns when the footer of the post shows the fallback, with the reason (task 6.14)', async () => {
    const { runner, log } = runnerOf(
      () => Promise.resolve(aSucceededRun(3, 3)),
      () => Promise.resolve({ ...PostResultOf.published(), generatedTextProblem: 'the text is empty' })
    )
    await runner.start(RunTrigger.Scheduled)
    expect(log.lines).toEqual([
      { level: 'warn', message: 'the footer of a post shows the fallback instead of a generated text' },
      { level: 'info', message: 'a post was published' }
    ])
  })

  it('starts nothing while a run works, and starts again once it ends', async () => {
    let finish: (run: FinishedSearchRun) => void = () => undefined
    const run = jest.fn(() => new Promise<FinishedSearchRun>((resolve) => (finish = resolve)))
    const { runner } = runnerOf(run)

    const first = runner.start(RunTrigger.Scheduled)
    expect(runner.start(RunTrigger.Manual)).toBeUndefined()
    finish(aSucceededRun(1, 0))
    await first
    await runner.idle()

    expect(runner.start(RunTrigger.Manual)).toBeDefined()
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('frees the runner after a run that could not be recorded, and idles without throwing', async () => {
    const run = jest.fn().mockRejectedValueOnce(new Error('the store is down')).mockResolvedValue(aSucceededRun(0, 0))
    const { runner } = runnerOf(run)

    const failing = runner.start(RunTrigger.Scheduled)
    await runner.idle()
    await expect(failing).rejects.toThrow('the store is down')

    expect(await runner.start(RunTrigger.Scheduled)).toEqual({ run: aSucceededRun(0, 0), post: PostResultOf.noPost() })
  })

  describe('what the administrators are told (task 6.16)', () => {
    it('gives the run and its post of a scheduled run, once the post is delivered', async () => {
      const { runner, scheduledRuns } = runnerOf(
        () => Promise.resolve(aSucceededRun(3, 3)),
        () => Promise.resolve(PostResultOf.notDelivered())
      )

      await runner.start(RunTrigger.Scheduled)

      expect(scheduledRuns.finished).toHaveBeenCalledWith(aSucceededRun(3, 3), PostResultOf.notDelivered())
      expect(scheduledRuns.interrupted).not.toHaveBeenCalled()
    })

    it('gives a failed scheduled run', async () => {
      const { runner, scheduledRuns } = runnerOf(() => Promise.resolve(aFailedRun('Tavily: 503')))

      await runner.start(RunTrigger.Scheduled)

      expect(scheduledRuns.finished).toHaveBeenCalledWith(aFailedRun('Tavily: 503'), PostResultOf.noPost())
    })

    it('gives the error of a scheduled run whose post could not be stored, and still rejects with it', async () => {
      const broken = new Error('the store is down')
      const { runner, scheduledRuns } = runnerOf(
        () => Promise.resolve(aSucceededRun(3, 3)),
        () => Promise.reject(broken)
      )

      await expect(runner.start(RunTrigger.Scheduled)).rejects.toBe(broken)

      expect(scheduledRuns.interrupted).toHaveBeenCalledWith(broken)
      expect(scheduledRuns.finished).not.toHaveBeenCalled()
    })

    it('tells nothing of a manual run, which /run answers, nor of a resend', async () => {
      const run = jest.fn().mockResolvedValueOnce(aFailedRun('Tavily: 503')).mockRejectedValueOnce(new Error('down'))
      const { runner, scheduledRuns } = runnerOf(run, undefined, () =>
        Promise.resolve({ ...PostResultOf.notDelivered(), failedFixedItems: [] } as ResendResult)
      )

      await runner.start(RunTrigger.Manual)
      await runner.idle()
      await expect(runner.start(RunTrigger.Manual)).rejects.toThrow('down')
      await runner.idle()
      await runner.resend('POST01')

      expect(scheduledRuns.finished).not.toHaveBeenCalled()
      expect(scheduledRuns.interrupted).not.toHaveBeenCalled()
    })
  })

  describe('a resend (task 6.12)', () => {
    const neverRuns = (): Promise<FinishedSearchRun> => Promise.reject(new Error('no run here'))

    it('sends the post again and logs what became of it', async () => {
      const published = { ...PostResultOf.published(), failedFixedItems: [] } as ResendResult
      const { runner, resend, log } = runnerOf(neverRuns, undefined, () => Promise.resolve(published))

      expect(await runner.resend('POST01')).toEqual(published)
      expect(resend).toHaveBeenCalledWith('POST01')
      expect(log.lines).toEqual([{ level: 'info', message: 'a post was published' }])
    })

    it('logs a post that again reached no channel as an error, and logs nothing for a post it refused', async () => {
      const notDelivered = { ...PostResultOf.notDelivered(), failedFixedItems: [] } as ResendResult
      const { runner, log, resend } = runnerOf(neverRuns, undefined, () => Promise.resolve(notDelivered))

      expect(await runner.resend('POST01')).toMatchObject({ outcome: PublishOutcome.NotDelivered })
      resend.mockResolvedValueOnce({ outcome: ResendOutcome.NotFound })
      expect(await runner.resend('NOPE01')).toEqual({ outcome: ResendOutcome.NotFound })
      expect(log.lines).toEqual([{ level: 'error', message: 'a post reached no channel' }])
    })

    it('starts no resend while a run works, and no run while a resend works', async () => {
      let finishRun: (run: FinishedSearchRun) => void = () => undefined
      let finishResend: (result: ResendResult) => void = () => undefined
      const { runner, resend } = runnerOf(
        () => new Promise<FinishedSearchRun>((resolve) => (finishRun = resolve)),
        undefined,
        () => new Promise<ResendResult>((resolve) => (finishResend = resolve))
      )

      const running = runner.start(RunTrigger.Scheduled)
      expect(runner.resend('POST01')).toBeUndefined()
      finishRun(aSucceededRun(1, 0))
      await running
      await runner.idle()

      const resending = runner.resend('POST01')
      expect(runner.start(RunTrigger.Manual)).toBeUndefined()
      expect(runner.resend('POST01')).toBeUndefined()
      finishResend({ outcome: ResendOutcome.NotFound })
      await resending
      await runner.idle()

      expect(resend).toHaveBeenCalledTimes(1)
      expect(runner.resend('POST01')).toBeDefined()
    })
  })

  it('idles at once when no run works', async () => {
    const { runner } = runnerOf(() => Promise.resolve(aSucceededRun(0, 0)))
    await expect(runner.idle()).resolves.toBeUndefined()
  })
})
