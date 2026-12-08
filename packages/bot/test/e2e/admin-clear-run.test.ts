import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { placesHolding, wholeStore } from '../support/run-id-places'
import { GeminiRoute, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import { useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the clearing of a run in the admin bot (task 6.17): a /run publishes a post and adds an outlet; /clear <code> shows them and
// changes nothing, /clear <code> confirm takes the post off the channel and leaves the store as it was before the run, with its id nowhere in
// the whole database; a second /run then finds the same news and publishes them again.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
const OTHER_ADMINISTRATOR = 102
// No time of the schedule comes during the spec; the news of the fixture is of 1 December, held by a window of 48 hours
const START = new Date('2026-12-02T04:59:48Z')
const ANSWER_WAIT_MS = 40000

describe('the clearing of a run in the admin bot', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''
  const publisherToken = (): string => world.environment()['PUBLISHER_BOT_TOKEN'] ?? ''
  let folder: string
  let sourcesFile: string

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'news-bot-clear-'))
    sourcesFile = join(folder, 'sources.json')
    const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 240, searchesPerRun: 12 }
    writeFileSync(
      sourcesFile,
      JSON.stringify({
        sources: [{ ...tavily, domains: ['pravda.com.ua'] }],
        outlets: { minKeptRuns: 1, maxAdded: 30, findFeeds: false }
      })
    )
  })
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  const queueRun = (): void => {
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { fixture: 'tavily/search-run.json' })
    }
    for (const answer of ['selection', 'events', 'writing-no-summary', 'language-ok']) {
      world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: `gemini/generate-content-run-${answer}.json` })
    }
  }

  const answersTo = (userId: number): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === userId)
      .map((call) => String(call.params['text']))

  const inChannel = (method: string): Record<string, unknown>[] =>
    world.telegram
      .calls(method)
      .filter((call) => call.token === publisherToken())
      .map((call) => call.params)

  /** Sends a command and gives the last of the `answers` it is answered with. */
  const ask = async (text: string, answers = 1, userId = ADMINISTRATOR): Promise<string> => {
    const total = answersTo(userId).length + answers
    world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: 1,
        date: 1,
        from: { id: userId, is_bot: false, first_name: 'Person' },
        chat: { id: userId, type: 'private' },
        text,
        entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]?.length ?? 0 }]
      }
    })
    await world.telegram.waitForCall(() => answersTo(userId).length >= total, ANSWER_WAIT_MS)
    return answersTo(userId)[total - 1] ?? ''
  }

  it('shows the run, clears it with its post and outlet once confirmed, and the next run publishes the same news', async () => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    world.telegram.setChatMember(ADMIN_CHAT, OTHER_ADMINISTRATOR, 'member')
    const bot = world.startBot({
      clockStart: START,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48', SOURCES_FILE: sourcesFile }
    })
    await bot.waitForLog('admin bot polling')
    const before = await wholeStore(world.db())

    queueRun()
    expect(await ask('/run', 2)).toContain('Опубліковано допис')
    const run = await world.db().collection('search_runs').findOne({})
    const runId = String(run?.['id'])
    const post = await world.db().collection('posts').findOne({})
    const published = inChannel(TelegramMethod.SendMessage)
    const after = await wholeStore(world.db())
    // The whole process wrote its run here: a place that /clear does not know of fails the comparison below
    expect(await placesHolding(world.db(), runId)).toEqual([
      'candidates.runId',
      'news_items.runId',
      'outlets.addedByRun',
      'posts.runId',
      'search_runs.id'
    ])

    const shown = await ask(`/clear ${runId}`)
    expect(shown).toContain(`Запуск ${runId}\nЧас: 02.12, `)
    expect(shown).toContain(`Допис: ${String(post?.['id'])} — опубліковано; канали: @example_news_channel`)
    expect(shown).toContain('Видання, які він додав і які буде видалено: example.ua')
    expect(shown).toContain(`/clear ${runId} confirm`)
    expect(await ask(`/clear ${runId} confirm`, 1, OTHER_ADMINISTRATOR)).toBe(shown)
    expect(await wholeStore(world.db())).toEqual(after)
    expect(inChannel(TelegramMethod.DeleteMessage)).toEqual([])

    const cleared = await ask(`/clear ${runId} confirm`)
    expect(cleared).toContain(`Запуск ${runId} очищено.`)
    expect(cleared).toContain('у базі не лишилося нічого з кодом цього запуску')
    const messages = (post?.['messages'] as { messageIds: string[] }[]).flatMap(({ messageIds }) => messageIds)
    expect(inChannel(TelegramMethod.DeleteMessage).map((params) => String(params['message_id']))).toEqual(messages)
    expect(await wholeStore(world.db())).toEqual(before)
    expect(await placesHolding(world.db(), runId)).toEqual([])
    expect(bot.logs.find((line) => line['msg'] === 'a search run was cleared')).toMatchObject({
      administratorId: ADMINISTRATOR,
      runId,
      posts: 1,
      left: []
    })
    expect(await ask(`/clear ${runId}`)).toContain('в базі нічого з цим кодом не лишилося')
    expect(await ask('/runs')).toBe('Запусків пошуку ще не було.')

    queueRun()
    expect(await ask('/run', 2)).toContain('Опубліковано допис')
    const again = inChannel(TelegramMethod.SendMessage).slice(published.length)
    expect(again.map((params) => params['text'])).toEqual(published.map((params) => params['text']))
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
    expect(bot.stderr).toBe('')
  })
})
