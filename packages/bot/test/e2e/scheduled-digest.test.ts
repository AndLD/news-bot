import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import type { BotProcess } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of a scheduled digest (task 4.6, the exit criteria of phase 4): the built process, started a few seconds before a time of the
// schedule, searches, selects and deduplicates as in the spec of a scheduled search run, then composes the post, checks its language,
// publishes it to every channel of the stub Telegram and stores it with the ids of its messages. The services are the stub servers.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNELS = ['@first_channel', '@second_channel']
const MEDIA_TEMPLATE = 'test/fixtures/templates/post-template-media.json'

describe('a scheduled digest', () => {
  const world = useE2eWorld()

  /** Queues the answers of a run: the search, the selection, the grouping by event, the writing of the post (task 6.11) and the checks. */
  const queueRun = (
    language: string,
    times = 1,
    writing = 'gemini/generate-content-run-writing-no-summary.json'
  ): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: writing })
    for (let check = 0; check < times; check++) {
      world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: language })
    }
  }

  const startAtTick = (changes: Record<string, string> = {}): BotProcess =>
    world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', TELEGRAM_CHANNELS: CHANNELS.join(','), ...changes }
    })

  it('publishes the digest to every channel in topic order, and stores the post with the ids of its messages', async () => {
    queueRun('gemini/generate-content-run-language-ok-summary.json', 1, 'gemini/generate-content-run-writing.json')

    const bot = startAtTick()
    await bot.waitForLog('a post was published', 30000)

    const sent = world.telegram.calls(TelegramMethod.SendMessage).filter((call) => call.token.startsWith('123456789:'))
    expect(sent.map((call) => call.params['chat_id'])).toEqual(CHANNELS)
    const text = String(sent[0]?.params['text'])
    // The layout of the owner's draft (task 6.10): the header and the weekday, the model's summary in a quote and each item's emoji (task
    // 6.11), a collapsed quote per topic, the source as the link, a footer; the two ends of the run's window (I-32), and each item's time (task 6.13)
    expect(
      text.startsWith(
        '<b>🇺🇦 ГОЛОВНЕ ЗА 2 ГРУДНЯ</b>\n<i>Середа · з 07:00 1 грудня до 07:00 2 грудня, новини, що стосуються кожного</i>\n\n' +
          '<blockquote><b>⚠️ Коротко:</b> Уряд змінив податковий кодекс, а військовий облік ведуть за новим порядком.</blockquote>\n\n' +
          '<b>💰 Економіка, фінанси, ІТ та світ</b>\n<blockquote expandable>🧾 '
      )
    ).toBe(true)
    expect(text.indexOf('Економіка, фінанси, ІТ та світ')).toBeLessThan(
      text.indexOf('🪖 Мобілізація та військовий облік')
    )
    expect(text).toMatch(
      /\n<blockquote expandable>🪖 Новий порядок військового обліку \(15:00\) · <a href="https:\/\/news5\.example\.ua\/2026\/12\/01\/story-5">[^<]+<\/a><\/blockquote>\n/
    )
    expect(
      text.endsWith(
        '\n\n<tg-spoiler>💬 Бережіть себе і перевіряйте графіки свого обленерго</tg-spoiler>\n#дайджест #Україна'
      )
    ).toBe(true)
    // No empty line between two topics or two items (I-18): the only ones set the header, the summary and the footer apart
    expect(text).toContain('</blockquote>\n<b>🪖 Мобілізація та військовий облік')
    expect(text.split('\n\n')).toHaveLength(4)
    expect(sent[1]?.params['text']).toBe(text)
    expect(world.gemini.requestsOf(GeminiRoute.GenerateContent)).toHaveLength(4)

    const posts = await world
      .db()
      .collection('posts')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      state: 'published',
      skippedItemIds: [],
      messages: [
        { channel: { network: 'telegram', address: CHANNELS[0] }, messageIds: ['1'] },
        { channel: { network: 'telegram', address: CHANNELS[1] }, messageIds: ['2'] }
      ]
    })
    expect(posts[0]?.['listedItemIds']).toHaveLength(2)
    expect(await world.db().collection('news_items').countDocuments({ state: 'listed' })).toBe(2)

    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('sends the media first, and a channel that fails does not stop the other', async () => {
    queueRun('gemini/generate-content-run-language-ok.json')
    // The first channel's photo goes out; its text is refused
    world.telegram.failNext(TelegramMethod.SendMessage, {
      error_code: 403,
      description: 'Forbidden: the bot was kicked'
    })

    const bot = startAtTick({ POST_TEMPLATE_FILE: MEDIA_TEMPLATE })
    const published = await bot.waitForLog('a post was published', 30000)

    expect(published).toMatchObject({ failedChannels: 1 })
    const sends = world.telegram
      .calls()
      .filter((call) => call.method.startsWith('send') && call.method !== 'sendChatAction')
    expect(sends.map((call) => [call.method, call.params['chat_id']])).toEqual([
      ['sendPhoto', CHANNELS[0]],
      ['sendMessage', CHANNELS[0]],
      ['sendPhoto', CHANNELS[1]],
      ['sendMessage', CHANNELS[1]]
    ])
    expect(sends[0]?.params).toEqual({ chat_id: CHANNELS[0], photo: 'https://example.com/cover.jpg' })
    const post = await world.db().collection('posts').findOne({})
    expect(post).toMatchObject({
      state: 'published',
      messages: [{ channel: { address: CHANNELS[1] }, messageIds: ['4', '5'] }]
    })
    await bot.stop('SIGTERM')
  })

  it('publishes into the topic of a forum group that a channel names, and stores the whole address', async () => {
    queueRun('gemini/generate-content-run-language-ok.json')
    const topic = '-1001234567890/42'

    const bot = startAtTick({ POST_TEMPLATE_FILE: MEDIA_TEMPLATE, TELEGRAM_CHANNELS: topic })
    await bot.waitForLog('a post was published', 30000)

    const sends = world.telegram
      .calls()
      .filter((call) => call.method.startsWith('send') && call.method !== 'sendChatAction')
    expect(sends.map((call) => [call.method, call.params['chat_id'], call.params['message_thread_id']])).toEqual([
      ['sendPhoto', '-1001234567890', 42],
      ['sendMessage', '-1001234567890', 42]
    ])
    const post = await world.db().collection('posts').findOne({})
    // The stub numbers the messages across the tests of this file, so only their count is checked
    expect(post).toMatchObject({
      state: 'published',
      messages: [
        { channel: { network: 'telegram', address: topic }, messageIds: [expect.any(String), expect.any(String)] }
      ]
    })
    await bot.stop('SIGTERM')
  })

  it('publishes with the title corrected a post whose second check still names it (I-16)', async () => {
    queueRun('gemini/generate-content-run-language-wrong.json')
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-language-still-named.json'
    })

    const bot = startAtTick()
    await bot.waitForLog('a post was published', 30000)

    const [sent] = world.telegram.calls(TelegramMethod.SendMessage)
    expect(String(sent?.params['text'])).toContain('Новий порядок (')
    expect(String(sent?.params['text'])).not.toContain('Новыи')
    const post = await world.db().collection('posts').findOne({})
    expect(post).toMatchObject({ state: 'published', skippedItemIds: [] })
    expect(post?.['listedItemIds']).toHaveLength(2)
    await bot.stop('SIGTERM')
  })

  it('does not publish a post no title of which is in Ukrainian after the corrections, and stores it as rejected', async () => {
    queueRun('gemini/generate-content-run-language-foreign.json', 2)

    const bot = startAtTick()
    await bot.waitForLog('a post was rejected', 30000)

    expect(
      world.telegram.calls(TelegramMethod.SendMessage).filter((call) => call.token.startsWith('123456789:'))
    ).toEqual([])
    const post = await world.db().collection('posts').findOne({})
    expect(post).toMatchObject({ state: 'rejected' })
    expect(String(post?.['rejectionReason'])).toContain('no news item of the post is in Ukrainian')
    await bot.stop('SIGTERM')
  })
})
