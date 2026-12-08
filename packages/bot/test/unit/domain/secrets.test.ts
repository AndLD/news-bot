import { REDACTED, secretCleaner } from '../../../src/domain/secrets'

const TOKEN = '123456789:AAmade-up-token-for-tests-00000000'

describe('secretCleaner', () => {
  const clean = secretCleaner(['gemini-made-up-key', 'tvly-made-up-key'])

  it('replaces a Telegram token on its own and in the address of a request, also one cut short', () => {
    expect(clean(`token ${TOKEN}.`)).toBe(`token ${REDACTED}.`)
    expect(clean(`request to https://api.telegram.org/bot${TOKEN}/getUpdates failed`)).toBe(
      `request to https://api.telegram.org/bot${REDACTED}/getUpdates failed`
    )
    expect(clean('https://api.telegram.org/bot123456789:AAmade')).toBe(`https://api.telegram.org/bot${REDACTED}`)
  })

  it('replaces the password of a MongoDB address and keeps the rest of it', () => {
    expect(clean('bad address mongodb+srv://bot:p%40ss!word@cluster.test/news-bot')).toBe(
      `bad address mongodb+srv://bot:${REDACTED}@cluster.test/news-bot`
    )
    expect(clean('{"msg":"mongodb://bot:made@up@host:27017/db","to":"a@b"}')).toBe(
      `{"msg":"mongodb://bot:${REDACTED}@host:27017/db","to":"a@b"}`
    )
  })

  it('replaces every configured key', () => {
    expect(clean('gemini-made-up-key and tvly-made-up-key and gemini-made-up-key')).toBe(
      `${REDACTED} and ${REDACTED} and ${REDACTED}`
    )
  })

  it('leaves ordinary text alone, also when a configured value is empty or too short to be a key', () => {
    const text = 'a run failed at 2026-12-08T09:00:00 on mongodb://localhost:27017/news-bot'
    expect(secretCleaner(['', 'run'])(text)).toBe(text)
    expect(secretCleaner()(text)).toBe(text)
  })
})
