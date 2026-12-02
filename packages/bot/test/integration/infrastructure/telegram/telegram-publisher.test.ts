import { MediaKind } from '../../../../src/domain/media-kind'
import { Network } from '../../../../src/domain/network'
import type { RenderedPost } from '../../../../src/domain/render-post'
import { TELEGRAM_MESSAGE_LIMIT } from '../../../../src/domain/split-post'
import { TelegramPublisher } from '../../../../src/infrastructure/telegram/telegram-publisher'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const CHANNELS = ['@news_test_channel', '-1009876543210']
const post: RenderedPost = { lines: ['<b>Новини</b>', '', '• перша', '• друга'] }

describe('TelegramPublisher', () => {
  // A stub of its own for each test, so the ids it gives start at 1
  let stub: TelegramStub
  const sleeps: number[] = []
  const warnings: unknown[][] = []
  let publisher: TelegramPublisher

  function publisherFor(channels: readonly string[], token = TOKEN): TelegramPublisher {
    return new TelegramPublisher({
      token,
      apiUrl: stub.url,
      channels,
      logger: { warn: (...args: unknown[]) => void warnings.push(args) },
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })
  }

  beforeEach(async () => {
    stub = new TelegramStub()
    await stub.start()
    sleeps.length = 0
    warnings.length = 0
    publisher = publisherFor(CHANNELS)
  })

  afterEach(async () => {
    await stub.stop()
  })

  it('sends a post with no media as its text alone to each channel, keeping the message ids', async () => {
    const publication = await publisher.publish(post)

    expect(publication.failed).toEqual([])
    expect(publication.delivered).toEqual([
      { channel: { network: Network.Telegram, address: CHANNELS[0] }, messageIds: ['1'] },
      { channel: { network: Network.Telegram, address: CHANNELS[1] }, messageIds: ['2'] }
    ])
    const calls = stub.calls()
    expect(calls.map((call) => call.method)).toEqual([TelegramMethod.SendMessage, TelegramMethod.SendMessage])
    expect(calls[0]?.token).toBe(TOKEN)
    expect(calls[0]?.params).toMatchObject({
      chat_id: CHANNELS[0],
      text: '<b>Новини</b>\n\n• перша\n• друга',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true }
    })
  })

  it('sends the media with no caption before the text, a photo or a video, and keeps both ids', async () => {
    const photo = await publisherFor([CHANNELS[0] ?? '']).publish({
      ...post,
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })
    const video = await publisherFor([CHANNELS[1] ?? '']).publish({
      ...post,
      media: { kind: MediaKind.Video, url: 'https://example.com/cover.mp4' }
    })

    expect(photo.delivered[0]?.messageIds).toEqual(['1', '2'])
    expect(video.delivered[0]?.messageIds).toEqual(['3', '4'])
    expect(stub.calls().map((call) => call.method)).toEqual([
      TelegramMethod.SendPhoto,
      TelegramMethod.SendMessage,
      TelegramMethod.SendVideo,
      TelegramMethod.SendMessage
    ])
    expect(stub.calls(TelegramMethod.SendPhoto)[0]?.params).toEqual({
      chat_id: CHANNELS[0],
      photo: 'https://example.com/cover.jpg'
    })
    expect(stub.calls(TelegramMethod.SendVideo)[0]?.params).toMatchObject({ video: 'https://example.com/cover.mp4' })
  })

  it('splits a long post between lines into messages in a row, and keeps every id in order', async () => {
    const lines = Array.from(
      { length: 3 },
      (_value, index) => `${String(index)}${'x'.repeat(TELEGRAM_MESSAGE_LIMIT - 1000)}`
    )

    const publication = await publisherFor([CHANNELS[0] ?? '']).publish({ lines })

    expect(publication.delivered[0]?.messageIds).toEqual(['1', '2', '3'])
    expect(stub.calls(TelegramMethod.SendMessage).map((call) => call.params['text'])).toEqual(lines)
  })

  it('records a channel that fails and still publishes to the others', async () => {
    stub.failNext(TelegramMethod.SendMessage, {
      error_code: 403,
      description: 'Forbidden: bot is not a member of the channel chat'
    })

    const publication = await publisher.publish(post)

    expect(publication.delivered.map((entry) => entry.channel.address)).toEqual([CHANNELS[1]])
    expect(publication.failed).toEqual([
      {
        channel: { network: Network.Telegram, address: CHANNELS[0] },
        reason: 'Telegram refused sendMessage with status 403: Forbidden: bot is not a member of the channel chat',
        messageIds: []
      }
    ])
    expect(warnings).toHaveLength(1)
    expect(JSON.stringify(warnings)).not.toContain(TOKEN)
  })

  it('keeps the id of the media that went out in a channel where the text then fails', async () => {
    stub.failNext(TelegramMethod.SendMessage, { error_code: 400, description: 'Bad Request: message is too long' })

    const publication = await publisherFor([CHANNELS[0] ?? '']).publish({
      ...post,
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })

    expect(publication.delivered).toEqual([])
    expect(publication.failed[0]?.messageIds).toEqual(['1'])
    expect(stub.calls()).toHaveLength(2)
  })

  it('waits the time Telegram gives after a rate limit, and tries the same message again', async () => {
    stub.failNext(TelegramMethod.SendMessage, {
      error_code: 429,
      description: 'Too Many Requests: retry after 7',
      parameters: { retry_after: 7 }
    })

    const publication = await publisherFor([CHANNELS[0] ?? '']).publish(post)

    expect(sleeps).toEqual([7000])
    expect(publication.failed).toEqual([])
    expect(stub.calls(TelegramMethod.SendMessage)).toHaveLength(2)
    expect(publication.delivered[0]?.messageIds).toEqual(['1'])
  })

  it('fails the channel after three rate limits in a row', async () => {
    for (let count = 0; count < 3; count++) {
      stub.failNext(TelegramMethod.SendMessage, {
        error_code: 429,
        description: 'Too Many Requests',
        parameters: { retry_after: 2 }
      })
    }

    const publication = await publisherFor([CHANNELS[0] ?? '']).publish(post)

    expect(sleeps).toEqual([2000, 2000])
    expect(publication.failed[0]?.reason).toContain('status 429')
  })

  it('fails a channel when Telegram cannot be reached', async () => {
    const unreachable = new TelegramPublisher({
      token: TOKEN,
      apiUrl: 'http://127.0.0.1:1',
      channels: [CHANNELS[0] ?? ''],
      logger: { warn: () => undefined }
    })

    const publication = await unreachable.publish(post)

    expect(publication.failed[0]?.reason).toBe('Telegram could not be reached for sendMessage')
    expect(JSON.stringify(publication)).not.toContain(TOKEN)
  })
})
