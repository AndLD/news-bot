import { z } from 'zod'

import { LanguageModelAnswerRefused } from '../../application/errors/language-model-answer-refused'
import { LanguageModelFailed } from '../../application/errors/language-model-failed'
import { LanguageModelUnavailable } from '../../application/errors/language-model-unavailable'
import type { LanguageModel, StructuredRequest } from '../../application/ports/language-model'
import { STRUCTURED_ANSWER_INSTRUCTION } from '../../application/prompts'
import { HttpStatus, isTransientStatus } from '../http/http-status'
import { RetryableFailure, retryWithBackoff, wait } from '../http/retry-with-backoff'

/** Tries of one request that fails transiently; the waits between them add up to 75 s, long enough for an overload of the model to pass (I-6). */
const MAX_TRIES_OF_REQUEST = 5
const MAX_TRIES_OF_ANSWER = 2
const NAMED_ISSUES = 3
const ISSUES_LENGTH = 500
const FIRST_BACKOFF_MS = 5000
const REQUEST_TIMEOUT_MS = 60_000
/** How much of the message of an error answer goes into the failure, and from there into the run's error and the log (I-14). */
const ERROR_MESSAGE_LENGTH = 500

export interface GeminiLanguageModelOptions {
  readonly apiKey: string
  /** The address of the Gemini API, with no trailing slash. */
  readonly apiUrl: string
  /** The model name, from the configuration. */
  readonly model: string
  /** Waits between two tries of a request that failed transiently; a test passes a fake. */
  readonly sleep?: (ms: number) => Promise<void>
  readonly firstBackoffMs?: number
  readonly requestTimeoutMs?: number
  /** The tries of one request that fails transiently; 5 unless given (I-27). */
  readonly maxTries?: number
  /** Told why an answer could not be used, each time (I-29). */
  readonly onRefusedAnswer?: (reason: string) => void
}

/** The answer of `generateContent` that the adapter reads: the text of the first candidate, which may be missing. */
const generateContentResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).optional() }).optional()
      })
    )
    .optional()
})

/** The error answer of the Gemini API, of which the adapter reads the message. */
const errorResponseSchema = z.object({ error: z.object({ message: z.string() }) })

/** The answer was not usable: this is the model's fault and worth one more request. */
class MalformedAnswer extends Error {}

/**
 * The Gemini API as the language model (design record 0001): structured output with a JSON schema made from the zod schema of the request,
 * temperature 0. A timeout, a rate limit or a transient error of the server (`isTransientStatus`) is retried with backoff (5 tries unless told otherwise, then `LanguageModelUnavailable`); an answer that is not JSON of the schema is asked for once
 * more, and a second one fails with `LanguageModelFailed`. Any other status fails at once, with the message of Gemini's answer.
 */
export class GeminiLanguageModel implements LanguageModel {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly firstBackoffMs: number
  private readonly requestTimeoutMs: number
  private readonly maxTries: number

  constructor(private readonly options: GeminiLanguageModelOptions) {
    this.sleep = options.sleep ?? wait
    this.firstBackoffMs = options.firstBackoffMs ?? FIRST_BACKOFF_MS
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
    this.maxTries = options.maxTries ?? MAX_TRIES_OF_REQUEST
  }

  async generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: `${STRUCTURED_ANSWER_INSTRUCTION}\n\n${request.instruction}` }] },
      contents: [{ role: 'user', parts: [{ text: request.input }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseJsonSchema: z.toJSONSchema(request.answer)
      }
    })
    let lastMalformed: MalformedAnswer | undefined
    for (let tries = 1; tries <= MAX_TRIES_OF_ANSWER; tries++) {
      const text = await this.post(body)
      const answer = parseAnswer(text, request.answer)
      if (!(answer instanceof MalformedAnswer)) {
        return answer
      }
      lastMalformed = answer
      this.options.onRefusedAnswer?.(answer.message)
    }
    throw new LanguageModelAnswerRefused(
      `${String(MAX_TRIES_OF_ANSWER)} answers in a row were not usable: ${lastMalformed?.message ?? ''}`,
      lastMalformed
    )
  }

  /** The text of the model's answer; a transient failure is tried again. */
  private post(body: string): Promise<string | undefined> {
    return retryWithBackoff(() => this.tryOnce(body), {
      maxTries: this.maxTries,
      firstBackoffMs: this.firstBackoffMs,
      sleep: this.sleep,
      exhausted: (failure) =>
        new LanguageModelUnavailable(`${failure.message}, tries made: ${String(this.maxTries)}`, failure)
    })
  }

  private async tryOnce(body: string): Promise<string | undefined> {
    let response: Response
    try {
      response = await fetch(
        `${this.options.apiUrl}/v1beta/models/${encodeURIComponent(this.options.model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.options.apiKey },
          body,
          signal: AbortSignal.timeout(this.requestTimeoutMs)
        }
      )
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new RetryableFailure('Gemini did not answer in time')
      }
      throw new LanguageModelFailed('Gemini could not be reached', error)
    }
    if (response.status === HttpStatus.TooManyRequests) {
      throw new RetryableFailure('Gemini limited the rate of requests')
    }
    if (isTransientStatus(response.status)) {
      throw new RetryableFailure(`Gemini answered with status ${String(response.status)}`)
    }
    if (!response.ok) {
      const message = await this.errorMessageOf(response)
      throw new LanguageModelFailed(
        `Gemini answered with status ${String(response.status)}${message === '' ? '' : `: ${message}`}`
      )
    }
    let payload: unknown
    try {
      payload = await response.json()
    } catch (error) {
      throw new LanguageModelFailed('Gemini answered with a body that is not JSON', error)
    }
    const parsed = generateContentResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new LanguageModelFailed('Gemini answered in an unexpected shape', parsed.error)
    }
    return parsed.data.candidates?.[0]?.content?.parts?.[0]?.text
  }

  /** What an error answer says, on one line, without the key and cut to `ERROR_MESSAGE_LENGTH`; empty when it has no readable message. */
  private async errorMessageOf(response: Response): Promise<string> {
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return ''
    }
    const parsed = errorResponseSchema.safeParse(payload)
    return parsed.success
      ? parsed.data.error.message
          .replaceAll(this.options.apiKey, '[key]')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, ERROR_MESSAGE_LENGTH)
      : ''
  }
}

/** The parsed answer, or the reason it is not usable. */
function parseAnswer<Answer>(text: string | undefined, schema: z.ZodType<Answer>): Answer | MalformedAnswer {
  if (text === undefined) {
    return new MalformedAnswer('the model gave no text')
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return new MalformedAnswer('the answer is not JSON', { cause: error })
  }
  const parsed = schema.safeParse(json)
  return parsed.success
    ? parsed.data
    : new MalformedAnswer(`the answer does not follow the schema: ${issuesOf(parsed.error)}`, { cause: parsed.error })
}

/** The first problems of an answer, where and what, cut short: never the answer itself. */
function issuesOf(error: z.ZodError): string {
  return error.issues
    .slice(0, NAMED_ISSUES)
    .map(({ path, message }) => (path.length === 0 ? message : `${path.join('.')}: ${message}`))
    .join('; ')
    .slice(0, ISSUES_LENGTH)
}
