import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatRunResult } from '../../../src/interfaces/admin-bot/format-run-result'
import { partialDeliveryText } from '../../../src/interfaces/admin-bot/format-partial-delivery'
import type { PublishedPost } from '../../../src/domain/post'
import { aFailedRun, aRunResult, aSucceededRun, PostResultOf } from '../../support/builders/run-result'

describe('formatRunResult', () => {
  const lines = (...rest: string[]): string => [AdminBotText.RunFinished(7, 2), ...rest].join('\n')

  it('names the post it published and the news items in it', () => {
    expect(formatRunResult(aRunResult(aSucceededRun(7, 2), PostResultOf.published()))).toBe(
      lines('Опубліковано допис POST01, новин у ньому: 2.')
    )
  })

  it('says no post was published when the run took no news', () => {
    expect(formatRunResult(aRunResult(aSucceededRun(7, 0)))).toBe(
      [AdminBotText.RunFinished(7, 0), AdminBotText.RunNoNews].join('\n')
    )
  })

  it('says why a rejected post was not published', () => {
    expect(formatRunResult(aRunResult(aSucceededRun(7, 2), PostResultOf.rejected('російські слова')))).toBe(
      lines(AdminBotText.RunRejected('POST01', 'російські слова'))
    )
  })

  it('names the channels that got only part of the post, with /resend for the rest (I-33)', () => {
    expect(formatRunResult(aRunResult(aSucceededRun(7, 2), PostResultOf.partlyDelivered()))).toBe(
      lines(
        'Опубліковано допис POST01, новин у ньому: 2.',
        'Допис POST01 дійшов не повністю:',
        '-100777: надіслано 1 з 2 повідомлень (Telegram could not be reached for sendMessage (ECONNRESET), tries made: 3)',
        'Надіслати решту — /resend POST01.'
      )
    )
  })

  it('says a post no channel took was not published', () => {
    expect(formatRunResult(aRunResult(aSucceededRun(7, 2), PostResultOf.notDelivered()))).toBe(
      lines(AdminBotText.RunNotDelivered('POST01'))
    )
  })

  it('names the sources that failed in the run, each with why', () => {
    const run = { ...aSucceededRun(7, 2), failedSources: [{ sourceId: 'rss', reason: 'the feed is down' }] }
    expect(formatRunResult(aRunResult(run, PostResultOf.published()))).toBe(
      lines('Опубліковано допис POST01, новин у ньому: 2.', 'Не відповіли джерела: rss (the feed is down)')
    )
  })

  it('names the fixed items the run left out, each with why (task 8.6)', () => {
    const run = {
      ...aSucceededRun(7, 2),
      failedSources: [{ sourceId: 'rss', reason: 'the feed is down' }],
      failedFixedItems: [{ itemId: 'nbu-rates', reason: 'the API answered with status 503' }]
    }
    expect(formatRunResult(aRunResult(run, PostResultOf.published()))).toBe(
      lines(
        'Опубліковано допис POST01, новин у ньому: 2.',
        'Не відповіли джерела: rss (the feed is down)',
        'Без фіксованих рядків: nbu-rates (the API answered with status 503)'
      )
    )
  })

  it('gives the error of a failed run, cut to 200 characters', () => {
    const text = formatRunResult(aRunResult(aFailedRun(`Tavily: ${'x'.repeat(300)}`)))
    expect(text).toBe([AdminBotText.RunFinished(0, 0), AdminBotText.RunFailed(`Tavily: ${'x'.repeat(192)}`)].join('\n'))
  })

  it('says why the footer of the post shows the fallback (task 6.14)', () => {
    const post = { ...PostResultOf.published(), generatedTextProblem: 'the text is empty' }
    expect(
      formatRunResult(aRunResult(aSucceededRun(7, 2), post))
        .split('\n')
        .at(-1)
    ).toBe('Унизу допису запасні слова замість написаних моделлю: the text is empty')
  })
})

describe('the partial delivery of an older post (I-33)', () => {
  it('names only the messages sent where the post kept no rendered text to count them', () => {
    const older: PublishedPost = { ...PostResultOf.partlyDelivered().post, rendered: undefined }

    expect(partialDeliveryText(older, (reason) => reason)).toBe(
      [
        'Допис POST01 дійшов не повністю:',
        '-100777: надіслано повідомлень: 1 (Telegram could not be reached for sendMessage (ECONNRESET), tries made: 3)',
        'Надіслати решту — /resend POST01.'
      ].join('\n')
    )
  })
})
