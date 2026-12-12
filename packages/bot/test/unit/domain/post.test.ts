import type { ChannelMessages } from '../../../src/domain/channel'
import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { Network } from '../../../src/domain/network'
import type { PostFields } from '../../../src/domain/post'
import {
  composePost,
  deletePost,
  isPartlyDelivered,
  leaveOutOfPost,
  messageCountOf,
  publishPost,
  rejectPost,
  withGeneratedText,
  withRestSent
} from '../../../src/domain/post'
import { MediaKind } from '../../../src/domain/media-kind'
import { PostState } from '../../../src/domain/post-state'
import { PostBlockKind, type RenderedPost } from '../../../src/domain/render-post'

const composedAt = new Date('2026-12-01T05:00:00Z')
const publishedAt = new Date('2026-12-01T05:01:00Z')
const deletedAt = new Date('2026-12-04T05:01:00Z')
const fields: PostFields = { id: 'K7Q2', runId: 'run-1', listedItemIds: ['a', 'b'], skippedItemIds: ['c'], composedAt }
const news = { network: Network.Telegram, address: '@news' }
const messages: ChannelMessages[] = [{ channel: news, messageIds: ['101', '102'] }]

describe('composePost', () => {
  it('composes a post of the listed and the skipped items', () => {
    expect(composePost(fields)).toEqual({ ...fields, state: PostState.Composed })
  })

  it('refuses a post with no post id', () => {
    expect(() => composePost({ ...fields, id: '' })).toThrow('a post needs a post id')
  })

  it('refuses a post that lists no item', () => {
    expect(() => composePost({ ...fields, listedItemIds: [] })).toThrow('the post K7Q2 lists no news item')
  })

  it('refuses an item both listed and skipped', () => {
    expect(() => composePost({ ...fields, skippedItemIds: ['b'] })).toThrow('names the news item b twice')
  })

  it('refuses an item listed twice', () => {
    expect(() => composePost({ ...fields, listedItemIds: ['a', 'a'] })).toThrow(DomainRuleViolation)
  })
})

describe('publishPost', () => {
  const composed = composePost(fields)

  it('keeps the message ids of every channel and the time', () => {
    const published = publishPost(composed, messages, publishedAt)
    expect(published).toMatchObject({ state: PostState.Published, publishedAt, messages, listedItemIds: ['a', 'b'] })
  })

  it('keeps the channels that missed the post, with the messages that went out there', () => {
    const missed = [
      { channel: { network: Network.Telegram, address: '@late' }, reason: 'Forbidden', messageIds: ['5'] }
    ]
    expect(publishPost(composed, messages, publishedAt, missed)).toMatchObject({ messages, missed })
  })

  it('accepts a post only a failed channel got the media of', () => {
    const missed = [{ channel: news, reason: 'Forbidden', messageIds: ['5'] }]
    expect(publishPost(composed, [], publishedAt, missed)).toMatchObject({ messages: [], missed })
  })

  it('refuses a publication when the missed channels sent nothing either', () => {
    const missed = [{ channel: news, reason: 'Forbidden', messageIds: [] }]
    expect(() => publishPost(composed, [], publishedAt, missed)).toThrow('published to no channel')
  })

  it('refuses a channel both delivered and missed, or missed twice', () => {
    const miss = { channel: news, reason: 'x', messageIds: [] }
    expect(() => publishPost(composed, messages, publishedAt, [miss])).toThrow('names the channel @news twice')
    const other = { channel: { network: Network.Telegram, address: '@o' }, reason: 'x', messageIds: [] }
    expect(() => publishPost(composed, messages, publishedAt, [other, other])).toThrow('names the channel @o twice')
  })

  it('refuses a publication to no channel', () => {
    expect(() => publishPost(composed, [], publishedAt)).toThrow('published to no channel')
  })

  it('refuses a channel with no message id', () => {
    expect(() => publishPost(composed, [{ channel: news, messageIds: [] }], publishedAt)).toThrow(
      'no message id in @news'
    )
  })

  it('refuses a channel named twice', () => {
    expect(() => publishPost(composed, [...messages, ...messages], publishedAt)).toThrow(
      'names the channel @news twice'
    )
  })

  it('refuses a publication before the composition', () => {
    expect(() => publishPost(composed, messages, new Date('2026-12-01T04:59:00Z'))).toThrow(DomainRuleViolation)
  })

  it('refuses to publish a post that is not composed', () => {
    const published = publishPost(composed, messages, publishedAt)
    expect(() => publishPost(published, messages, publishedAt)).toThrow('the post K7Q2 is published, not composed')
  })
})

describe('rejectPost', () => {
  const composed = composePost(fields)

  it('keeps the reason and the time of the rejection', () => {
    expect(rejectPost(composed, 'орфографія', publishedAt)).toMatchObject({
      state: PostState.Rejected,
      rejectionReason: 'орфографія',
      rejectedAt: publishedAt
    })
  })

  it('refuses a rejection with no reason', () => {
    expect(() => rejectPost(composed, ' ', publishedAt)).toThrow('needs a reason')
  })

  it('refuses to reject a published post', () => {
    expect(() => rejectPost(publishPost(composed, messages, publishedAt), 'x', publishedAt)).toThrow(
      DomainRuleViolation
    )
  })
})

describe('deletePost', () => {
  const published = publishPost(composePost(fields), messages, publishedAt)

  it('keeps the deletion time, the publication and the message ids', () => {
    const deleted = deletePost(published, deletedAt)
    expect(deleted).toMatchObject({ state: PostState.Deleted, deletedAt, publishedAt, messages })
  })

  it('refuses to delete a post twice, so the first deletion time stays', () => {
    const deleted = deletePost(published, deletedAt)
    expect(() => deletePost(deleted, new Date('2026-12-05T00:00:00Z'))).toThrow(
      'the post K7Q2 is deleted, not published'
    )
    expect(deleted.deletedAt).toBe(deletedAt)
  })

  it('refuses to delete a post that was never published', () => {
    expect(() => deletePost(composePost(fields), deletedAt)).toThrow(DomainRuleViolation)
  })

  it('refuses a deletion before the publication', () => {
    expect(() => deletePost(published, composedAt)).toThrow(DomainRuleViolation)
  })
})

describe('leaveOutOfPost (I-16)', () => {
  const post = composePost({
    id: 'POST01',
    runId: 'run-1',
    listedItemIds: ['a', 'b'],
    skippedItemIds: ['c'],
    composedAt: new Date('2026-12-08T10:00:00Z')
  })

  it('moves the items to the skipped ones', () => {
    expect(leaveOutOfPost(post, new Set(['a']))).toEqual({ ...post, listedItemIds: ['b'], skippedItemIds: ['c', 'a'] })
  })

  it('keeps the generated text of the post, as every later state does (task 6.14)', () => {
    const written = withGeneratedText(post, 'Ви сильні')
    const at = new Date('2026-12-08T10:05:00Z')
    expect(leaveOutOfPost(written, new Set(['a']))).toMatchObject({ listedItemIds: ['b'], generatedText: 'Ви сильні' })
    expect(publishPost(written, messages, at)).toMatchObject({ generatedText: 'Ви сильні' })
    expect(rejectPost(written, 'російською', at)).toMatchObject({ generatedText: 'Ви сильні' })
    expect(publishPost(post, messages, at)).not.toHaveProperty('generatedText')
  })

  it('refuses to leave the post with no listed item', () => {
    expect(() => leaveOutOfPost(post, new Set(['a', 'b']))).toThrow(DomainRuleViolation)
  })
})

describe('a partly delivered post (I-33)', () => {
  const other = { network: Network.Telegram, address: '-100777' }
  const third = { network: Network.Telegram, address: '-100888' }
  const rendered: RenderedPost = {
    media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' },
    blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>Новини</b>'] }]
  }
  const dropped = {
    channel: other,
    reason: 'Telegram could not be reached for sendMessage (ECONNRESET)',
    messageIds: ['7']
  }
  const partly = publishPost(composePost(fields), messages, publishedAt, [dropped], rendered)

  it('keeps the rendered post while a channel misses a part of it, and is partly delivered', () => {
    expect(partly.rendered).toBe(rendered)
    expect(isPartlyDelivered(partly)).toBe(true)
  })

  it('keeps no rendered post when every channel has it whole', () => {
    const whole = publishPost(composePost(fields), messages, publishedAt, [], rendered)

    expect(whole).not.toHaveProperty('rendered')
    expect(isPartlyDelivered(whole)).toBe(false)
  })

  it('is not partly delivered when it is composed, or when it missed a channel before the rendered post was kept', () => {
    expect(isPartlyDelivered(composePost(fields))).toBe(false)
    expect(isPartlyDelivered(publishPost(composePost(fields), messages, publishedAt, [dropped]))).toBe(false)
  })

  it('counts the messages of a post: its media, then its texts', () => {
    expect(messageCountOf(rendered)).toBe(2)
    expect(messageCountOf({ blocks: rendered.blocks })).toBe(1)
  })

  it('moves a channel that got the rest to those that have it whole, and keeps no rendered post when none misses it', () => {
    const sent = withRestSent(partly, other, ['8'])

    expect(sent.messages).toEqual([...messages, { channel: other, messageIds: ['7', '8'] }])
    expect(sent.missed).toEqual([])
    expect(sent).not.toHaveProperty('rendered')
    expect(isPartlyDelivered(sent)).toBe(false)
  })

  it('keeps the rendered post while another channel still misses a part', () => {
    const two = publishPost(
      composePost(fields),
      messages,
      publishedAt,
      [dropped, { channel: third, reason: 'r', messageIds: [] }],
      rendered
    )

    const sent = withRestSent(two, other, ['8'])

    expect(sent.missed).toEqual([{ channel: third, reason: 'r', messageIds: [] }])
    expect(sent.rendered).toBe(rendered)
  })

  it('keeps a channel that the rest failed again as missed, with the new ids, the new reason and whether it is uncertain', () => {
    expect(withRestSent(partly, other, [], { reason: 'again', uncertain: true }).missed).toEqual([
      { channel: other, reason: 'again', messageIds: ['7'], uncertain: true }
    ])
    expect(withRestSent(partly, other, ['8'], { reason: 'once more', uncertain: false }).missed).toEqual([
      { channel: other, reason: 'once more', messageIds: ['7', '8'] }
    ])
  })

  it('refuses the rest of a channel the post did not miss', () => {
    expect(() => withRestSent(partly, news, ['9'])).toThrow('the post K7Q2 did not miss the channel @news')
    expect(() => withRestSent(publishPost(composePost(fields), messages, publishedAt), other, [])).toThrow(
      DomainRuleViolation
    )
  })
})
