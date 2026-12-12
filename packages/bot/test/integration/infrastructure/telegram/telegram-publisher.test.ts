import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { MediaKind } from '../../../../src/domain/media-kind'
import { Network } from '../../../../src/domain/network'
import { PostBlockKind, type RenderedPost } from '../../../../src/domain/render-post'
import {
  formattingSize,
  TELEGRAM_ENTITY_LIMIT,
  TELEGRAM_FORMATTING_LIMIT,
  TELEGRAM_MESSAGE_LIMIT
} from '../../../../src/domain/split-post'
import { TelegramPublisher } from '../../../../src/infrastructure/telegram/telegram-publisher'
import { TelegramMethod, TelegramStub } from '../../../support/stubs/telegram-stub'

const TOKEN = '123456789:test-publisher-token-0000000000000'
const CHANNELS = ['@news_test_channel', '-1009876543210']
const post: RenderedPost = {
  blocks: [
    { kind: PostBlockKind.Lines, lines: ['<b>Новини</b>'] },
    { kind: PostBlockKind.Quote, heading: '<b>Тема</b>', lines: ['• перша', '• друга'] }
  ]
}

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
      text: '<b>Новини</b>\n\n<b>Тема</b>\n<blockquote expandable>• перша\n• друга</blockquote>',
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

  it('sends every message of a post into the topic of a forum group that a channel names, and keeps the whole address', async () => {
    const topic = '-1001234567890/42'
    const publication = await publisherFor([topic, CHANNELS[0] ?? '']).publish({
      ...post,
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })

    expect(publication.delivered.map((delivered) => delivered.channel.address)).toEqual([topic, CHANNELS[0]])
    expect(stub.calls().map((call) => [call.method, call.params['chat_id'], call.params['message_thread_id']])).toEqual(
      [
        [TelegramMethod.SendPhoto, '-1001234567890', 42],
        [TelegramMethod.SendMessage, '-1001234567890', 42],
        [TelegramMethod.SendPhoto, CHANNELS[0], undefined],
        [TelegramMethod.SendMessage, CHANNELS[0], undefined]
      ]
    )
  })

  it('splits a long post between lines into messages in a row, and keeps every id in order', async () => {
    const lines = Array.from(
      { length: 3 },
      (_value, index) => `${String(index)}${'x'.repeat(TELEGRAM_MESSAGE_LIMIT - 1000)}`
    )

    const publication = await publisherFor([CHANNELS[0] ?? '']).publish({
      blocks: [{ kind: PostBlockKind.Lines, lines }]
    })

    expect(publication.delivered[0]?.messageIds).toEqual(['1', '2', '3'])
    expect(stub.calls(TelegramMethod.SendMessage).map((call) => call.params['text'])).toEqual(lines)
  })

  it('splits a post of 30 items with links and highlights by the entity limit, which Telegram refuses whole (I-12)', async () => {
    const items = Array.from(
      { length: 30 },
      (_value, index) =>
        `▪️ Новина <code>${String(index)}</code> до <u>5 грудня</u>, <code>7</code> · <a href="https://example.com/${String(index)}">Джерело</a>`
    )
    const tagsOf = (text: unknown): number => String(text).match(/<[a-z][^>]*>/gi)?.length ?? 0
    const long: RenderedPost = {
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['<b>Новини</b>'] },
        { kind: PostBlockKind.Quote, heading: '<b>Тема</b>', lines: items }
      ]
    }
    // The post as one message, as the split sent it before I-12, is refused as Telegram refused it
    const whole = await fetch(`${stub.url}/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHANNELS[1],
        parse_mode: 'HTML',
        text: `<b>Новини</b>\n\n<b>Тема</b>\n${items.join('\n')}`
      })
    })
    expect(await whole.json()).toMatchObject({ ok: false, description: 'Bad Request: ENTITIES_TOO_LONG' })

    const publication = await publisherFor([CHANNELS[1] ?? '']).publish(long)

    expect(publication.failed).toEqual([])
    const texts = stub
      .calls(TelegramMethod.SendMessage)
      .slice(1)
      .map((call) => call.params['text'])
    expect(texts.length).toBeGreaterThan(1)
    expect(publication.delivered[0]?.messageIds).toHaveLength(texts.length)
    for (const text of texts) {
      expect(tagsOf(text)).toBeLessThanOrEqual(TELEGRAM_ENTITY_LIMIT)
    }
    expect(
      texts
        .join('\n')
        .split('\n')
        .filter((line) => line.includes('▪️'))
    ).toHaveLength(items.length)
  })

  it('splits a post of 30 links of 470 characters by the formatting size, which Telegram refuses whole (I-13)', async () => {
    const items = Array.from({ length: 30 }, (_value, index) => {
      const head = `https://news.google.com/rss/articles/${String(index)}-`
      return `▪️ Новина ${String(index)} · <a href="${head}${'x'.repeat(470 - head.length)}">Джерело</a>`
    })
    const long: RenderedPost = {
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['<b>Новини</b>'] },
        { kind: PostBlockKind.Quote, heading: '<b>Тема</b>', lines: items }
      ]
    }
    // The post as one message, as the split sent it before I-13, is refused as Telegram refused it
    const whole = await fetch(`${stub.url}/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: CHANNELS[1],
        parse_mode: 'HTML',
        text: `<b>Новини</b>\n\n<b>Тема</b>\n${items.join('\n')}`
      })
    })
    expect(await whole.json()).toMatchObject({ ok: false, description: 'Bad Request: ENTITIES_TOO_LONG' })

    const publication = await publisherFor([CHANNELS[1] ?? '']).publish(long)

    expect(publication.failed).toEqual([])
    const texts = stub
      .calls(TelegramMethod.SendMessage)
      .slice(1)
      .map((call) => String(call.params['text']))
    expect(texts.length).toBeGreaterThan(1)
    expect(publication.delivered[0]?.messageIds).toHaveLength(texts.length)
    for (const text of texts) {
      expect(formattingSize(text)).toBeLessThanOrEqual(TELEGRAM_FORMATTING_LIMIT)
    }
    expect(
      texts
        .join('\n')
        .split('\n')
        .filter((line) => line.includes('▪️'))
    ).toHaveLength(items.length)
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

  it('fails a channel when Telegram cannot be reached after 3 tries, 1 and 3 seconds apart, naming the error’s code (I-33)', async () => {
    // A port that was just closed refuses the connection
    const closed = createServer()
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve))
    const { port } = closed.address() as AddressInfo
    await new Promise((resolve) => closed.close(resolve))
    const unreachable = new TelegramPublisher({
      token: TOKEN,
      apiUrl: `http://127.0.0.1:${String(port)}`,
      channels: [CHANNELS[0] ?? ''],
      logger: { warn: (...args: unknown[]) => void warnings.push(args) },
      sleep: (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      }
    })

    const publication = await unreachable.publish(post)

    expect(publication.failed).toEqual([
      {
        channel: { network: Network.Telegram, address: CHANNELS[0] },
        reason: 'Telegram could not be reached for sendMessage (ECONNREFUSED), tries made: 3',
        messageIds: []
      }
    ])
    expect(sleeps).toEqual([1000, 3000])
    expect(warnings[0]).toEqual([
      { method: 'sendMessage', code: 'ECONNREFUSED', try: 1 },
      'a send to Telegram failed, it is tried again'
    ])
    expect(JSON.stringify(publication)).not.toContain(TOKEN)
  })

  it('sends the rest of a post to one channel from a given message on (I-33)', async () => {
    const withMedia: RenderedPost = { ...post, media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' } }

    const rest = await publisher.sendRest(withMedia, { network: Network.Telegram, address: CHANNELS[1] ?? '' }, 1)

    expect(rest).toEqual({ messageIds: ['1'] })
    expect(stub.calls().map((call) => [call.method, call.params.chat_id])).toEqual([
      [TelegramMethod.SendMessage, CHANNELS[1]]
    ])
  })

  describe('against a Bot API that misbehaves', () => {
    let server: Server | undefined

    async function serving(handler: Parameters<typeof createServer>[1]): Promise<string> {
      const created = createServer(handler)
      server = created
      await new Promise<void>((resolve) => created.listen(0, '127.0.0.1', resolve))
      return `http://127.0.0.1:${String((created.address() as AddressInfo).port)}`
    }

    afterEach(async () => {
      server?.closeAllConnections()
      await new Promise((resolve) => server?.close(resolve))
      server = undefined
    })

    function against(apiUrl: string, requestTimeoutMs?: number): TelegramPublisher {
      return new TelegramPublisher({
        token: TOKEN,
        apiUrl,
        channels: [CHANNELS[0] ?? ''],
        logger: { warn: () => undefined },
        sleep: (ms) => {
          sleeps.push(ms)
          return Promise.resolve()
        },
        ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs })
      })
    }

    it('fails the channel on an answer that is not JSON', async () => {
      const url = await serving((_request, response) => response.end('<html>bad gateway</html>'))

      const publication = await against(url).publish(post)

      expect(publication.failed[0]?.reason).toBe(
        'Telegram answered sendMessage with status 200 and a body that is not JSON'
      )
    })

    it('fails the channel on an ok answer that holds no message id', async () => {
      const url = await serving((_request, response) => response.end(JSON.stringify({ ok: true, result: true })))

      const publication = await against(url).publish(post)

      expect(publication.failed[0]?.reason).toBe('Telegram refused sendMessage with status 200: no description')
    })

    it('fails the channel when Telegram does not answer in time, at once and as uncertain, since the message may have gone out', async () => {
      let calls = 0
      const url = await serving(() => {
        calls += 1
      })

      const publication = await against(url, 50).publish(post)

      expect(publication.failed[0]).toMatchObject({
        reason: 'Telegram did not answer sendMessage in time',
        uncertain: true,
        messageIds: []
      })
      expect(calls).toBe(1)
      expect(sleeps).toEqual([])
    })

    /** A Bot API that answers the first call and drops the connection of the next `drops` calls, as on 2026-12-09 (I-33). */
    async function droppingAfterFirst(drops: number): Promise<{ url: string; calls: () => number }> {
      let calls = 0
      const url = await serving((request, response) => {
        calls += 1
        if (calls > 1 && calls <= 1 + drops) {
          request.socket.destroy()
          return
        }
        response.end(JSON.stringify({ ok: true, result: { message_id: 120 + calls } }))
      })
      return { url, calls: () => calls }
    }
    const withMedia: RenderedPost = { ...post, media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' } }

    it('tries again a send whose connection was dropped, and the channel gets the whole post (I-33)', async () => {
      const api = await droppingAfterFirst(1)

      const publication = await against(api.url).publish(withMedia)

      expect(publication.failed).toEqual([])
      expect(publication.delivered[0]?.messageIds).toEqual(['121', '123'])
      expect(sleeps).toEqual([1000])
      expect(api.calls()).toBe(3)
    })

    it('records the messages sent before the connection failed 3 times, with the error’s code (I-33)', async () => {
      const api = await droppingAfterFirst(3)

      const publication = await against(api.url).publish(withMedia)

      expect(publication.delivered).toEqual([])
      expect(publication.failed).toEqual([
        {
          channel: { network: Network.Telegram, address: CHANNELS[0] },
          reason: expect.stringMatching(
            /^Telegram could not be reached for sendMessage \(\w+\), tries made: 3$/
          ) as string,
          messageIds: ['121']
        }
      ])
      expect(sleeps).toEqual([1000, 3000])
      expect(api.calls()).toBe(4)
    })

    it('reports the rest that a dropped connection stopped, with the messages sent before it (I-33)', async () => {
      const api = await droppingAfterFirst(3)
      const twoTexts: RenderedPost = {
        media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' },
        blocks: post.blocks
      }

      const rest = await against(api.url).sendRest(
        twoTexts,
        { network: Network.Telegram, address: CHANNELS[0] ?? '' },
        0
      )

      expect(rest).toEqual({
        messageIds: ['121'],
        failure: { reason: expect.stringContaining('tries made: 3') as string, uncertain: false }
      })
    })

    it('waits a second after a rate limit that gives no time', async () => {
      let calls = 0
      const url = await serving((_request, response) => {
        calls += 1
        response.statusCode = calls === 1 ? 429 : 200
        response.end(JSON.stringify(calls === 1 ? { ok: false } : { ok: true, result: { message_id: 5 } }))
      })

      const publication = await against(url).publish(post)

      expect(sleeps).toEqual([1000])
      expect(publication.delivered[0]?.messageIds).toEqual(['5'])
    })
  })

  it('does not hide a bug as a failed channel', async () => {
    const broken = { ...post, media: { kind: 'audio', url: 'https://example.com/a.mp3' } } as unknown as RenderedPost

    await expect(publisher.publish(broken)).rejects.toThrow(TypeError)
  })
})
