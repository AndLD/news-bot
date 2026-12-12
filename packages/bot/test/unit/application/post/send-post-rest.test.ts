import type { RestDelivery } from '../../../../src/application/ports/publisher'
import { REST_LATER_WAITS_MS, SendPostRest } from '../../../../src/application/post/send-post-rest'
import type { Channel, MissedChannel } from '../../../../src/domain/channel'
import { Network } from '../../../../src/domain/network'
import { composePost, type PublishedPost, publishPost } from '../../../../src/domain/post'
import { PostBlockKind, type RenderedPost } from '../../../../src/domain/render-post'

const MINUTE_MS = 60_000
const news: Channel = { network: Network.Telegram, address: '@news' }
const other: Channel = { network: Network.Telegram, address: '-100777' }
const rendered: RenderedPost = { blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>Новини</b>'] }] }
const composedAt = new Date('2026-12-09T17:00:00Z')
const fields = { id: 'EKT7AQ', runId: 'run-1', listedItemIds: ['a'], skippedItemIds: [], composedAt }
const dropped: MissedChannel = {
  channel: other,
  reason: 'Telegram could not be reached for sendMessage',
  messageIds: ['124']
}

const partlyDelivered = (...missed: MissedChannel[]): PublishedPost =>
  publishPost(composePost(fields), [{ channel: news, messageIds: ['1', '2'] }], composedAt, missed, rendered)

describe('SendPostRest (I-33)', () => {
  let replies: RestDelivery[]
  let sends: { channel: string; from: number }[]
  let sleeps: number[]
  const saved: PublishedPost[] = []
  const log = { info: jest.fn(), warn: jest.fn() }
  const sendPostRest = (): SendPostRest =>
    new SendPostRest({
      posts: {
        save: (post) => {
          saved.push(post as PublishedPost)
          return Promise.resolve()
        }
      },
      publisher: {
        sendRest: (_post, channel, from) => {
          sends.push({ channel: channel.address, from })
          return Promise.resolve(
            replies.shift() ?? { messageIds: [], failure: { reason: 'no reply', uncertain: false } }
          )
        }
      },
      log,
      laterWaitsMs: REST_LATER_WAITS_MS,
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })

  beforeEach(() => {
    replies = []
    sends = []
    sleeps = []
    saved.length = 0
    log.info.mockClear()
  })

  it('waits 2, then 3 more minutes: about 2 and 5 minutes after the post', () => {
    expect(REST_LATER_WAITS_MS).toEqual([2 * MINUTE_MS, 3 * MINUTE_MS])
  })

  it('sends the rest later from the first unsent message, stores the whole post and stops', async () => {
    replies = [{ messageIds: ['125', '126'] }]

    const post = await sendPostRest().later(partlyDelivered(dropped))

    expect(sleeps).toEqual([2 * MINUTE_MS])
    expect(sends).toEqual([{ channel: '-100777', from: 1 }])
    expect(post.messages).toEqual([
      { channel: news, messageIds: ['1', '2'] },
      { channel: other, messageIds: ['124', '125', '126'] }
    ])
    expect(post.missed).toEqual([])
    expect(saved).toEqual([post])
    expect(log.info).toHaveBeenCalledWith(
      { postId: 'EKT7AQ', channel: '-100777', from: 1, sent: 2, reason: undefined },
      'the rest of a post was sent'
    )
  })

  it('tries once more after the second wait, going on from the message the first stopped at', async () => {
    replies = [
      { messageIds: ['125'], failure: { reason: 'reset', uncertain: false } },
      { messageIds: [], failure: { reason: 'reset again', uncertain: false } }
    ]

    const post = await sendPostRest().later(partlyDelivered(dropped))

    expect(sleeps).toEqual([2 * MINUTE_MS, 3 * MINUTE_MS])
    expect(sends).toEqual([
      { channel: '-100777', from: 1 },
      { channel: '-100777', from: 2 }
    ])
    expect(post.missed).toEqual([{ channel: other, reason: 'reset again', messageIds: ['124', '125'] }])
    expect(post.rendered).toBe(rendered)
  })

  it('sends nothing later to a channel whose last message may have gone out', async () => {
    const post = partlyDelivered({ ...dropped, uncertain: true })

    expect(await sendPostRest().later(post)).toBe(post)
    expect(sleeps).toEqual([])
    expect(sends).toEqual([])
  })

  it('sends later to the other channels, and leaves the uncertain one as it was', async () => {
    const third: Channel = { network: Network.Telegram, address: '-100888' }
    replies = [{ messageIds: ['9'] }]

    const post = await sendPostRest().later(
      partlyDelivered({ ...dropped, uncertain: true }, { channel: third, reason: 'r', messageIds: [] })
    )

    expect(sends).toEqual([{ channel: '-100888', from: 0 }])
    expect(post.missed).toEqual([{ ...dropped, uncertain: true }])
    expect(sleeps).toEqual([2 * MINUTE_MS])
  })

  it('sends at once, for /resend, to every channel that misses a part, the uncertain one too', async () => {
    replies = [{ messageIds: ['125'] }]

    const post = await sendPostRest().now(partlyDelivered({ ...dropped, uncertain: true }))

    expect(sleeps).toEqual([])
    expect(sends).toEqual([{ channel: '-100777', from: 1 }])
    expect(post.missed).toEqual([])
  })

  it('ends the later sends when the wait is cut short by the stop of the bot, the post as it is stored', async () => {
    const stopping = new SendPostRest({
      posts: { save: () => Promise.reject(new Error('not used')) },
      publisher: { sendRest: () => Promise.reject(new Error('not used')) },
      log,
      laterWaitsMs: REST_LATER_WAITS_MS,
      sleep: () => Promise.reject(new Error('the bot stopped'))
    })
    const post = partlyDelivered(dropped)

    expect(await stopping.later(post)).toBe(post)
    expect(log.warn).toHaveBeenCalledWith(
      { postId: 'EKT7AQ', reason: 'the bot stopped' },
      'the rest of a post was not sent: the wait was cut short'
    )
  })

  it('leaves a post that is not partly delivered as it is', async () => {
    const whole = publishPost(composePost(fields), [{ channel: news, messageIds: ['1'] }], composedAt)

    expect(await sendPostRest().now(whole)).toBe(whole)
    expect(await sendPostRest().later(whole)).toBe(whole)
    expect(saved).toEqual([])
  })
})
