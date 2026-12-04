import type { PostResult } from '../../../../src/application/post/publish-run-post'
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
  post: () => Promise<PostResult> = () => Promise.resolve(PostResultOf.published())
): { runner: SearchRunner; log: RecordingLog; publish: jest.Mock } {
  const log = new RecordingLog()
  const publish = jest.fn(post)
  return { runner: new SearchRunner({ runSearch: { run }, publishRunPost: { publish }, log }), log, publish }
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

  it('idles at once when no run works', async () => {
    const { runner } = runnerOf(() => Promise.resolve(aSucceededRun(0, 0)))
    await expect(runner.idle()).resolves.toBeUndefined()
  })
})
