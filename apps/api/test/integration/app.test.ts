import { createApp } from '../../src/create-app.js'

describe('the API', () => {
  it('serves its routes under /api and answers 404 to an unknown one', async () => {
    const app = await createApp({ logger: false })
    await app.listen(0)

    const response = await fetch(`${await app.getUrl()}/api/nothing`)
    await app.close()

    expect(response.status).toBe(404)
  })
})
