import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NbuStub } from '../support/stubs/nbu-stub'
import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { PACKAGE_ROOT } from './support/bot-process'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the fixed items (task 8.6): a scheduled run with the shipped topics file, its NBU requests pointed at a stub of the NBU's API,
// fills the economy topic's first line with the day's rates of the dollar and the euro, linked to the NBU's page of that date; when the
// API fails, the post goes out without that line and the run records why.
const FIRST_TICK = new Date('2026-12-02T04:59:55Z')
const CHANNEL = '@first_channel'
const NBU_LINE =
  '💵 НБУ: долар — <code>45,21</code> грн, євро — <code>49,11</code> грн · ' +
  '<a href="https://bank.gov.ua/ua/markets/exchangerates?date=02.12.2026&amp;period=daily">НБУ</a>'

describe('the fixed items of a topic', () => {
  const world = useE2eWorld()
  const nbu = new NbuStub()
  let folder: string
  let topicsFile: string

  beforeAll(async () => {
    await nbu.start()
    folder = mkdtempSync(join(tmpdir(), 'news-bot-fixed-items-'))
    topicsFile = join(folder, 'topics.json')
    // The shipped file, its API's address pointed at the stub and no retry, so that a failing API fails the item at once
    const shipped = readFileSync(join(PACKAGE_ROOT, 'config', 'topics.json'), 'utf8')
    writeFileSync(
      topicsFile,
      shipped
        .replaceAll('https://bank.gov.ua/NBUStatService', `${nbu.url}/NBUStatService`)
        .replace('"retries": 2', '"retries": 0')
    )
  })

  afterEach(() => {
    nbu.failure = undefined
    nbu.clearRequests()
  })

  afterAll(async () => {
    await nbu.stop()
    rmSync(folder, { recursive: true, force: true })
  })

  const queueRun = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-language-ok.json' })
  }

  const postText = (): string =>
    String(
      world.telegram.calls(TelegramMethod.SendMessage).find((call) => call.token.startsWith('123456789:'))?.params[
        'text'
      ]
    )

  it('starts the economy topic with the NBU’s rates of the post’s date, and keeps news of the rates out of the selection', async () => {
    queueRun()

    const bot = world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', TELEGRAM_CHANNELS: CHANNEL, TOPICS_FILE: topicsFile }
    })
    await bot.waitForLog('a post was published', 30000)

    expect(postText()).toContain(`<b>💰 Економіка, фінанси, ІТ та світ</b>\n<blockquote expandable>${NBU_LINE}\n`)
    expect(nbu.requests.map((request) => [request.query['valcode'], request.query['date']]).sort()).toEqual([
      ['EUR', '20261202'],
      ['USD', '20261202']
    ])
    const [selection] = world.gemini.requestsOf(GeminiRoute.GenerateContent)
    expect(JSON.stringify(selection?.body)).toContain('fixed:nbu-rates')
    const [run] = await world.db().collection('search_runs').find({}).toArray()
    expect(run?.['fixedItems']).toEqual([expect.objectContaining({ id: 'nbu-rates', topicId: 'economy' })])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })

  it('publishes the post without the line when the API fails, and records why', async () => {
    nbu.failure = { status: 500, body: {} }
    queueRun()

    const bot = world.startBot({
      clockStart: FIRST_TICK,
      changes: { SEARCH_SCHEDULE: '07:00', TELEGRAM_CHANNELS: CHANNEL, TOPICS_FILE: topicsFile }
    })
    const leftOut = await bot.waitForLog('a fixed item was left out', 30000)
    await bot.waitForLog('a post was published', 30000)

    expect(leftOut).toMatchObject({ fixedItem: 'nbu-rates', reason: 'the API answered with status 500' })
    expect(postText()).toContain('<b>💰 Економіка, фінанси, ІТ та світ</b>\n<blockquote expandable>')
    expect(postText()).not.toContain('НБУ: долар')
    const [run] = await world.db().collection('search_runs').find({}).toArray()
    expect(run?.['failedFixedItems']).toEqual([{ itemId: 'nbu-rates', reason: 'the API answered with status 500' }])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })

  it('makes no request and shows no rates in a post of a Saturday (task 8.9)', async () => {
    queueRun()

    // The fixtures' news are of Tuesday, so the first run looks back far enough to take them
    const bot = world.startBot({
      clockStart: new Date('2026-12-05T04:59:55Z'),
      changes: {
        SEARCH_SCHEDULE: '07:00',
        LOOK_BACK_HOURS: '120',
        TELEGRAM_CHANNELS: CHANNEL,
        TOPICS_FILE: topicsFile
      }
    })
    await bot.waitForLog('a post was published', 30000)

    expect(postText()).toContain('<b>💰 Економіка, фінанси, ІТ та світ</b>\n<blockquote expandable>')
    expect(postText()).not.toContain('НБУ: долар')
    expect(nbu.requests).toEqual([])
    const [selection] = world.gemini.requestsOf(GeminiRoute.GenerateContent)
    expect(JSON.stringify(selection?.body)).not.toContain('fixed:nbu-rates')
    const [run] = await world.db().collection('search_runs').find({}).toArray()
    expect(run?.['fixedItems']).toBeUndefined()
    expect(run?.['failedFixedItems']).toBeUndefined()
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })
})
