import type { RunNotice } from '../../../../src/application/ports/run-notice'
import { ScheduledRunNotices } from '../../../../src/application/search/scheduled-run-notices'
import { aFailedRun, aSucceededRun, PostResultOf } from '../../../support/builders/run-result'

const NOW = new Date('2026-12-03T05:05:00Z')
const STARTED_AT = new Date('2026-12-03T05:00:00Z')

function noticesOf(failedBefore: number): {
  notices: ScheduledRunNotices
  notice: Record<keyof RunNotice, jest.Mock>
  count: jest.Mock
  warnings: { fields: object; message: string }[]
} {
  const notice: Record<keyof RunNotice, jest.Mock> = {
    runFailed: jest.fn().mockResolvedValue(undefined),
    runsRecovered: jest.fn().mockResolvedValue(undefined),
    postRejected: jest.fn().mockResolvedValue(undefined),
    postNotDelivered: jest.fn().mockResolvedValue(undefined),
    postPartlyDelivered: jest.fn().mockResolvedValue(undefined),
    runInterrupted: jest.fn().mockResolvedValue(undefined)
  }
  const count = jest.fn(() => Promise.resolve(failedBefore))
  const warnings: { fields: object; message: string }[] = []
  const notices = new ScheduledRunNotices({
    runs: { failedScheduledInARow: count },
    notice,
    clock: { now: () => NOW },
    log: { warn: (fields, message) => warnings.push({ fields, message }) }
  })
  return { notices, notice, count, warnings }
}

const sent = (notice: Record<keyof RunNotice, jest.Mock>): string[] =>
  Object.entries(notice).flatMap(([name, mock]) => (mock.mock.calls.length > 0 ? [name] : []))

describe('what the admin chat is told of the scheduled runs', () => {
  it.each([
    [0, 1],
    [2, 3],
    [5, 6],
    [11, 12]
  ])('tells a failed run after %i failed ones, as number %i in a row', async (before, inARow) => {
    const { notices, notice, count } = noticesOf(before)

    await notices.finished(aFailedRun('Gemini: 503'), PostResultOf.noPost())

    expect(count).toHaveBeenCalledWith(STARTED_AT)
    expect(notice.runFailed).toHaveBeenCalledWith(STARTED_AT, 'Gemini: 503', inARow)
    expect(sent(notice)).toEqual(['runFailed'])
  })

  it.each([1, 3, 4, 6, 8])('tells nothing of a failed run after %i failed ones', async (before) => {
    const { notices, notice } = noticesOf(before)

    await notices.finished(aFailedRun('Gemini: 503'), PostResultOf.noPost())

    expect(sent(notice)).toEqual([])
  })

  it('tells the first run that succeeds after failed ones, with how many failed', async () => {
    const { notices, notice } = noticesOf(11)

    await notices.finished(aSucceededRun(3, 3), PostResultOf.published())

    expect(notice.runsRecovered).toHaveBeenCalledWith(STARTED_AT, 11)
    expect(sent(notice)).toEqual(['runsRecovered'])
  })

  it.each([PostResultOf.noPost(), PostResultOf.published()])(
    'tells nothing of a run that succeeds after a successful one: %j',
    async (post) => {
      const { notices, notice } = noticesOf(0)

      await notices.finished(aSucceededRun(3, 3), post)

      expect(sent(notice)).toEqual([])
    }
  )

  it('tells a rejected post with its id and the reason', async () => {
    const { notices, notice } = noticesOf(0)

    await notices.finished(aSucceededRun(3, 3), PostResultOf.rejected('wrong language'))

    expect(notice.postRejected).toHaveBeenCalledWith(STARTED_AT, 'POST01', 'wrong language')
    expect(sent(notice)).toEqual(['postRejected'])
  })

  it('tells a post a channel got only part of, after the later sends of the rest (I-33)', async () => {
    const { notices, notice } = noticesOf(0)
    const partly = PostResultOf.partlyDelivered()

    await notices.finished(aSucceededRun(3, 3), partly)

    expect(notice.postPartlyDelivered).toHaveBeenCalledWith(STARTED_AT, partly.post)
    expect(sent(notice)).toEqual(['postPartlyDelivered'])
  })

  it('tells a post no channel took, also when it tells that the runs work again', async () => {
    const { notices, notice } = noticesOf(2)

    await notices.finished(aSucceededRun(3, 3), PostResultOf.notDelivered())

    expect(notice.postNotDelivered).toHaveBeenCalledWith(STARTED_AT, 'POST01')
    expect(sent(notice)).toEqual(['runsRecovered', 'postNotDelivered'])
  })

  it('tells of a run that broke off, with the time and the error', async () => {
    const { notices, notice } = noticesOf(0)

    await notices.interrupted(new Error('the store failed to save the search run run-1'))
    await notices.interrupted('a thrown string')

    expect(notice.runInterrupted.mock.calls).toEqual([
      [NOW, 'the store failed to save the search run run-1'],
      [NOW, 'a thrown string']
    ])
  })

  it('logs a notice that cannot be sent, by its message only, and goes on to the next one', async () => {
    const { notices, notice, warnings } = noticesOf(2)
    const failure = Object.assign(new Error("Network request for 'sendMessage' failed!"), {
      error: new Error('request to https://api.telegram.org/botSECRET/sendMessage failed')
    })
    notice.runsRecovered.mockRejectedValue(failure)
    notice.postNotDelivered.mockRejectedValue('no network')

    await expect(notices.finished(aSucceededRun(3, 3), PostResultOf.notDelivered())).resolves.toBeUndefined()

    expect(warnings).toEqual([
      {
        fields: { runId: 'run-1', reason: "Network request for 'sendMessage' failed!" },
        message: 'the notice of a scheduled run could not be sent'
      },
      {
        fields: { runId: 'run-1', postId: 'POST01', reason: 'no network' },
        message: 'the notice of a scheduled run could not be sent'
      }
    ])
  })

  it('logs a failed run whose count cannot be read, and tells nothing', async () => {
    const { notices, notice, count, warnings } = noticesOf(0)
    count.mockRejectedValue(new Error('the store failed to count the failed scheduled search runs'))

    await notices.finished(aFailedRun('Gemini: 503'), PostResultOf.noPost())

    expect(sent(notice)).toEqual([])
    expect(warnings).toHaveLength(1)
  })
})
