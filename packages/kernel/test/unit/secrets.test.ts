import { REDACTED, secretCleaner } from '../../src/index.js'

describe('the cleaning of secrets', () => {
  const clean = secretCleaner(['a-configured-key', 'short'])
  const token = `123456789:${'x'.repeat(35)}`

  it.each([
    ['a token in an address', 'GET /bot42:abc_def-1/send', `GET /bot${REDACTED}/send`],
    ['a token on its own', `token ${token}.`, `token ${REDACTED}.`],
    ['a PostgreSQL password', 'postgresql://news:p@ss@db:5432/x', `postgresql://news:${REDACTED}@db:5432/x`],
    ['a Redis password', 'redis://:local-stack@redis:6379', `redis://:${REDACTED}@redis:6379`],
    ['a MongoDB password', '"mongodb+srv://u:secret@host/db"', `"mongodb+srv://u:${REDACTED}@host/db"`],
    ['a configured key', 'key a-configured-key was refused', `key ${REDACTED} was refused`]
  ])('replaces %s', (_what, text, cleaned) => {
    expect(clean(text)).toBe(cleaned)
  })

  it('leaves ordinary text, and a placeholder too short to be a key', () => {
    expect(secretCleaner()('a short run at https://example.com:443/a')).toBe('a short run at https://example.com:443/a')
    expect(clean('short')).toBe('short')
  })
})
