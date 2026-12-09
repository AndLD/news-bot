import type { ChannelMessages } from '../../../src/domain/channel'
import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { Network } from '../../../src/domain/network'
import type { PostFields } from '../../../src/domain/post'
import {
  composePost,
  deletePost,
  leaveOutOfPost,
  publishPost,
  rejectPost,
  withGeneratedText
} from '../../../src/domain/post'
import { PostState } from '../../../src/domain/post-state'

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
