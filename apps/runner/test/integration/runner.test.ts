import { testServices } from '../support/services.js'
import { PublishingModule } from '@news-bot/modules/publishing'
import { createRunner } from '../../src/create-runner.js'

describe('the runner', () => {
  it('loads the modules of its stages', async () => {
    const runner = await createRunner({ logger: false }, testServices())

    expect(runner.get(PublishingModule)).toBeInstanceOf(PublishingModule)
    await runner.close()
  })
})
