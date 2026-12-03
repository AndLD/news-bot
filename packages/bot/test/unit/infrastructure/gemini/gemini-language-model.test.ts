import { z } from 'zod'

import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { GeminiLanguageModel } from '../../../../src/infrastructure/gemini/gemini-language-model'

const request = { instruction: 'Judge.', input: 'Item c1', answer: z.object({ verdict: z.string() }) }
const answer = (): Response =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'keep' }) }] } }] })
const status = (code: number): Response => Response.json({ error: { code } }, { status: code })

describe('GeminiLanguageModel (statuses)', () => {
  const sleeps: number[] = []
  const model = new GeminiLanguageModel({
    apiKey: 'k',
    apiUrl: 'http://gemini.invalid',
    model: 'm',
    sleep: (ms) => {
      sleeps.push(ms)
      return Promise.resolve()
    }
  })
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    sleeps.length = 0
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('tries again after a 503 and returns the next answer', async () => {
    fetchMock.mockResolvedValueOnce(status(503)).mockResolvedValueOnce(answer())

    await expect(model.generateStructured(request)).resolves.toEqual({ verdict: 'keep' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sleeps).toEqual([5000])
  })

  it('fails with LanguageModelFailed when every try answers 503', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(503)))

    await expect(model.generateStructured(request)).rejects.toThrow(LanguageModelFailed)
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('does not try again after a 400', async () => {
    fetchMock.mockResolvedValueOnce(status(400))

    await expect(model.generateStructured(request)).rejects.toThrow(/status 400/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
