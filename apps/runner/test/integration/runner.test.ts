import { PublishingModule } from '@news-bot/modules/publishing'
import { createRunner } from '../../src/create-runner.js'

describe('the runner', () => {
  it('loads the modules of its stages', async () => {
    const runner = await createRunner({ logger: false })

    expect(runner.get(PublishingModule)).toBeInstanceOf(PublishingModule)
    await runner.close()
  })
})
