import { readEnvironment } from '@news-bot/kernel'
import { environmentSchema } from '../../src/environment.js'

describe("the runner's environment", () => {
  it('needs the addresses of the store and the queue', () => {
    expect(() => readEnvironment(environmentSchema, {})).toThrow(/DATABASE_URL.*REDIS_URL/)
    expect(
      readEnvironment(environmentSchema, { DATABASE_URL: 'postgresql://a:b@c/d', REDIS_URL: 'redis://c' })
    ).toMatchObject({ RUNNER_HEALTH_PORT: 3002 })
  })
})
