import { geminiAnswer, GeminiRoute, readFixture, TavilyRoute } from '../support/stubs/replay-stub'
import { TelegramMethod } from '../support/stubs/telegram-stub'
import type { BotProcess } from './support/bot-process'
import { SHIPPED_TEMPLATE, useE2eWorld } from './support/e2e-world'
import { SEARCHES } from './support/searches'

// The spec of the footer's generated line (task 6.14) with the shipped template: two posts in a row end with different texts of the model, the
// second request naming the first text as one not to repeat; and a post whose request fails goes out with the fallback, named in the answer to
// /run. The other specs use the template without its prompt.
const ADMIN_CHAT = -1001234567890
const ADMINISTRATOR = 101
const FIRST_RUN = new Date('2026-12-02T04:59:48Z')
const SECOND_RUN = new Date('2026-12-02T18:00:00Z')
const ANSWER_WAIT_MS = 40000
const FIRST_TEXT = 'Знайдіть сьогодні хвилину для теплого чаю і тиші'
const SECOND_TEXT = 'Подзвоніть тому, за ким скучили: ваш голос гріє'

describe('the generated line of the footer', () => {
  const world = useE2eWorld()
  const adminToken = (): string => world.environment()['ADMIN_BOT_TOKEN'] ?? ''

  /** Queues the answers of a run up to the post, whose news are of `day` December. */
  const queueSearch = (day: string): void => {
    const news = JSON.parse(
      JSON.stringify(readFixture('tavily/search-run.json'))
        .replaceAll('01 Dec 2026', `${day} Dec 2026`)
        .replaceAll('2026/12/01', `2026/12/${day}`)
    ) as unknown
    for (let search = 0; search < SEARCHES; search++) {
      world.tavily.queueReply(TavilyRoute.Search, { status: 200, body: news })
    }
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-selection.json' })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: 'gemini/generate-content-run-events.json' })
  }

  /** Queues the writing of the post and the language check, of the two titles and the generated text when there is one. */
  const queuePost = (language: string): void => {
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      fixture: 'gemini/generate-content-run-writing-no-summary.json'
    })
    world.gemini.queueReply(GeminiRoute.GenerateContent, { fixture: language })
  }

  const answers = (): string[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token === adminToken() && call.params['chat_id'] === ADMINISTRATOR)
      .map((call) => String(call.params['text']))

  const footers = (): (string | undefined)[] =>
    world.telegram
      .calls(TelegramMethod.SendMessage)
      .filter((call) => call.token !== adminToken())
      .map((call) => String(call.params['text']).split('\n\n').at(-1))

  const startBot = async (): Promise<BotProcess> => {
    world.telegram.setChatMember(ADMIN_CHAT, ADMINISTRATOR, 'member')
    const bot = world.startBot({
      clockStart: FIRST_RUN,
      changes: { SEARCH_SCHEDULE: '16:00', LOOK_BACK_HOURS: '48', POST_TEMPLATE_FILE: SHIPPED_TEMPLATE }
    })
    await bot.waitForLog('admin bot polling')
    return bot
  }

  /** Sends /run and waits for the answer that ends it, the admin bot's answer number `total`. */
  const run = async (total: number): Promise<string | undefined> => {
    world.telegram.queueUpdate(adminToken(), {
      message: {
        message_id: 1,
        date: 1,
        from: { id: ADMINISTRATOR, is_bot: false, first_name: 'Person' },
        chat: { id: ADMINISTRATOR, type: 'private' },
        text: '/run',
        entities: [{ type: 'bot_command', offset: 0, length: 4 }]
      }
    })
    await world.telegram.waitForCall(() => answers().length >= total, ANSWER_WAIT_MS)
    return answers()[total - 1]
  }

  it('ends two posts in a row with different texts, the first one given to the model as one not to repeat', async () => {
    queueSearch('01')
    world.gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ text: FIRST_TEXT }))
    queuePost('gemini/generate-content-run-language-ok-summary.json')
    const bot = await startBot()
    expect(await run(2)).toContain('Опубліковано допис')

    await bot.setClock(SECOND_RUN)
    queueSearch('02')
    world.gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer({ text: SECOND_TEXT }))
    queuePost('gemini/generate-content-run-language-ok-summary.json')
    expect(await run(4)).toContain('Опубліковано допис')

    expect(footers()).toEqual([
      `<tg-spoiler>💬 ${FIRST_TEXT}</tg-spoiler>\n#дайджест #Україна`,
      `<tg-spoiler>💬 ${SECOND_TEXT}</tg-spoiler>\n#дайджест #Україна`
    ])
    const requests = world.gemini
      .requestsOf(GeminiRoute.GenerateContent)
      .map((request) => JSON.stringify(request.body))
      .filter((body) => body.includes('earlierTexts'))
    expect(requests).toHaveLength(2)
    expect(requests[0]).not.toContain(FIRST_TEXT)
    expect(requests[1]).toContain(FIRST_TEXT)
    // The shipped prompt is filled with the moment of each post in Kyiv time (I-36): about 07:00, then 20:00 of Wednesday the 2nd
    expect(requests[0]).toContain('Середа, 2 грудня')
    expect(requests[0]).toContain('пора доби: ранок')
    expect(requests[1]).toContain('пора доби: вечір')
    const posts = await world.db().collection('posts').find({}).sort({ composedAt: 1 }).toArray()
    expect(posts.map((post) => [String(post['state']), String(post['generatedText'])])).toEqual([
      ['published', FIRST_TEXT],
      ['published', SECOND_TEXT]
    ])
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })

  it('publishes a post whose request fails with the fallback, logs why and names it in the answer to /run', async () => {
    queueSearch('01')
    world.gemini.queueReply(GeminiRoute.GenerateContent, {
      status: 400,
      body: { error: { code: 400, message: 'Request contains an invalid argument.', status: 'INVALID_ARGUMENT' } }
    })
    queuePost('gemini/generate-content-run-language-ok.json')
    const bot = await startBot()

    const answer = await run(2)

    expect(answer).toContain('Опубліковано допис')
    expect(answer).toContain('\nУнизу допису запасні слова замість написаних моделлю: the language model failed')
    expect(footers()).toEqual([
      '<tg-spoiler>💬 Бережіть себе і перевіряйте графіки свого обленерго</tg-spoiler>\n#дайджест #Україна'
    ])
    await bot.waitForLog('the footer of a post shows the fallback instead of a generated text')
    expect(await world.db().collection('posts').findOne({})).not.toHaveProperty('generatedText')
    expect(await bot.stop('SIGTERM')).toEqual({ code: 0, signal: null })
  })
})
