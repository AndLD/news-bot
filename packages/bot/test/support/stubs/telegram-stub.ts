import { StubServer, type RecordedRequest, type StubReply } from './stub-server'

/** The methods of the Telegram Bot API the stub answers with more than `true`. */
export const TelegramMethod = {
  DeleteMessage: 'deleteMessage',
  GetChatMember: 'getChatMember',
  GetMe: 'getMe',
  GetUpdates: 'getUpdates',
  SendMessage: 'sendMessage',
  SendPhoto: 'sendPhoto',
  SendVideo: 'sendVideo'
} as const
export type TelegramMethod = (typeof TelegramMethod)[keyof typeof TelegramMethod]

/** A call of a bot the stub received: which bot (its token), which method and with what parameters. */
export interface TelegramCall {
  readonly token: string
  readonly method: string
  readonly params: Readonly<Record<string, unknown>>
  readonly request: RecordedRequest
}

/** An update as the Bot API serves it; the stub numbers it when `update_id` is left out. */
export type TelegramUpdate = Readonly<Record<string, unknown>> & { readonly update_id?: number }

/** A failure the stub answers instead of the next call of a method, as the Bot API reports one. */
export interface TelegramFailure {
  readonly error_code: number
  readonly description: string
  readonly parameters?: Readonly<Record<string, unknown>>
}

const BOT_PATH = /^\/bot([^/]+)\/([A-Za-z]+)$/
/** The longest a long poll is held, whatever `timeout` the bot asks for, so a test never waits on a forgotten poll. */
const MAX_HOLD_SECONDS = 30
const MESSAGE_METHODS: readonly string[] = [
  TelegramMethod.SendMessage,
  TelegramMethod.SendPhoto,
  TelegramMethod.SendVideo
]

const ok = (result: unknown): StubReply => ({ status: 200, body: { ok: true, result } })

/** The most formatting entities of a message, as Telegram refuses more (I-12): TDLib's `MAX_USER_ENTITY_COUNT`. */
const MAX_ENTITIES = 100

/**
 * The most bytes of a message's formatting data, as Telegram refused more when measured (I-13): the addresses of its links plus at least
 * `MIN_ENTITY_BYTES` for each entity.
 */
const MAX_FORMATTING_BYTES = 10_000
const MIN_ENTITY_BYTES = 16

/**
 * The refusal of a message in Telegram's HTML that carries more formatting entities than Telegram takes, or more formatting data, counting one
 * entity for each opening tag and the fewest bytes measured for each: the fewest a text makes, so a refusal here is one Telegram would give.
 */
function tooManyEntities(call: TelegramCall): StubReply | undefined {
  const text = call.params['text']
  if (call.params['parse_mode'] !== 'HTML' || typeof text !== 'string') {
    return undefined
  }
  const entities = text.match(/<[a-z][^>]*>/gi)?.length ?? 0
  const addresses = [...text.matchAll(/<a\s[^>]*?href="([^"]*)"/gi)].reduce(
    (bytes, [, href = '']) => bytes + Buffer.byteLength(href.replaceAll('&amp;', '&'), 'utf8'),
    0
  )
  return entities > MAX_ENTITIES || addresses + MIN_ENTITY_BYTES * entities > MAX_FORMATTING_BYTES
    ? { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request: ENTITIES_TOO_LONG' } }
    : undefined
}

function callOf(request: RecordedRequest): TelegramCall | undefined {
  const match = BOT_PATH.exec(request.path)
  if (!match?.[1] || !match[2]) {
    return undefined
  }
  const body =
    typeof request.body === 'object' && request.body !== null ? (request.body as Record<string, unknown>) : {}
  return { token: match[1], method: match[2], params: { ...request.query, ...body }, request }
}

/**
 * A stub of the Telegram Bot API (stack §4). It records every call of every bot, serves the updates a test queues to the bot's long polling
 * (`getUpdates` waits until one is queued or its `timeout` ends), answers the methods that send with a message of increasing id (refusing an HTML text of more than 100 formatting entities, or of more
 * formatting data than Telegram took when measured, with `ENTITIES_TOO_LONG`, as Telegram does), and any other
 * method with `true`. The bots reach it by its `url` as their API root: `<url>/bot<token>/<method>`.
 */
export class TelegramStub extends StubServer {
  private readonly queued = new Map<string, Required<Pick<TelegramUpdate, 'update_id'>>[]>()
  private readonly arrived = new EventTarget()
  private readonly failures = new Map<string, { readonly failure: TelegramFailure; readonly token?: string }[]>()
  private readonly members = new Map<string, string>()
  private readonly breaks = new Map<string, number>()
  private nextUpdateId = 1
  private nextMessageId = 1

  /** The calls received so far, oldest first; with a method, only the calls of that method. */
  calls(method?: string): TelegramCall[] {
    return this.requests
      .map(callOf)
      .filter((call): call is TelegramCall => call !== undefined && (method === undefined || call.method === method))
  }

  /** Resolves with the first call, received or still to come, that matches. */
  async waitForCall(matches: (call: TelegramCall) => boolean, timeoutMs?: number): Promise<TelegramCall> {
    const request = await this.waitForRequest((candidate) => {
      const call = callOf(candidate)
      return call !== undefined && matches(call)
    }, timeoutMs)
    return callOf(request) as TelegramCall
  }

  /** Queues an update for the bot of `token` and returns its `update_id`; a waiting long poll of that bot gets it at once. */
  queueUpdate(token: string, update: TelegramUpdate): number {
    const updateId = update.update_id ?? this.nextUpdateId
    this.nextUpdateId = Math.max(this.nextUpdateId, updateId + 1)
    const queue = this.queued.get(token) ?? []
    queue.push({ ...update, update_id: updateId })
    this.queued.set(token, queue)
    this.arrived.dispatchEvent(new Event(token))
    return updateId
  }

  /** Sets the status (`member`, `left`, `kicked`, …) the chat reports for a person; a person never set is unknown to the chat (`getChatMember` fails with 400). */
  setChatMember(chatId: number, userId: number, status: string): void {
    this.members.set(`${String(chatId)}:${String(userId)}`, status)
  }

  /** Makes the next call of `method` by any bot, or by the bot of `token` when given, fail as the Bot API reports a failure. */
  failNext(method: string, failure: TelegramFailure, token?: string): void {
    this.failures.set(method, [
      ...(this.failures.get(method) ?? []),
      { failure, ...(token === undefined ? {} : { token }) }
    ])
  }

  /** Makes the next call of `method` by any bot end with a broken connection, unanswered and not delivered. */
  breakNext(method: string): void {
    this.breaks.set(method, (this.breaks.get(method) ?? 0) + 1)
  }

  protected override handle(request: RecordedRequest, closing: AbortSignal): StubReply | Promise<StubReply> {
    const call = callOf(request)
    if (!call) {
      return { status: 404, body: { ok: false, error_code: 404, description: 'Not Found' } }
    }
    const breaking = this.breaks.get(call.method) ?? 0
    if (breaking > 0) {
      this.breaks.set(call.method, breaking - 1)
      return { status: 0, body: undefined, broken: true }
    }
    const failure = this.takeFailure(call)
    if (failure) {
      return { status: failure.error_code, body: { ok: false, ...failure } }
    }
    if (call.method === TelegramMethod.GetUpdates) {
      return this.updates(call, closing)
    }
    if (call.method === TelegramMethod.GetChatMember) {
      return this.chatMember(call)
    }
    if (call.method === TelegramMethod.GetMe) {
      return ok(this.botOf(call.token))
    }
    if (MESSAGE_METHODS.includes(call.method)) {
      return tooManyEntities(call) ?? ok(this.messageOf(call))
    }
    return ok(true)
  }

  private takeFailure(call: TelegramCall): TelegramFailure | undefined {
    const queued = this.failures.get(call.method) ?? []
    const index = queued.findIndex((entry) => entry.token === undefined || entry.token === call.token)
    return index === -1 ? undefined : queued.splice(index, 1)[0]?.failure
  }

  private async updates(call: TelegramCall, closing: AbortSignal): Promise<StubReply> {
    const offset = Number(call.params['offset'] ?? 0)
    const holdSeconds = Math.min(Number(call.params['timeout'] ?? 0), MAX_HOLD_SECONDS)
    // An offset confirms every update before it, as in the Bot API
    const pending = (this.queued.get(call.token) ?? []).filter((update) => update.update_id >= offset)
    this.queued.set(call.token, pending)
    if (pending.length > 0 || holdSeconds <= 0) {
      return ok(pending)
    }
    await new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        this.arrived.removeEventListener(call.token, done)
        closing.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, holdSeconds * 1000)
      this.arrived.addEventListener(call.token, done)
      closing.addEventListener('abort', done)
    })
    return ok((this.queued.get(call.token) ?? []).filter((update) => update.update_id >= offset))
  }

  private chatMember(call: TelegramCall): StubReply {
    const { chat_id: chatId, user_id: userId } = call.params
    const status = this.members.get(`${String(chatId)}:${String(userId)}`)
    if (status === undefined) {
      return { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request: user not found' } }
    }
    return ok({
      status,
      user: { id: userId, is_bot: false, first_name: 'Person' },
      ...(status === 'restricted' ? { is_member: false } : {})
    })
  }

  private botOf(token: string): Record<string, unknown> {
    const id = Number(token.split(':')[0])
    return {
      id,
      is_bot: true,
      first_name: `Stub bot ${String(id)}`,
      username: `stub_${String(id)}_bot`,
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false
    }
  }

  private messageOf(call: TelegramCall): Record<string, unknown> {
    const { chat_id: chatId, text, caption } = call.params
    return {
      message_id: this.nextMessageId++,
      date: Math.floor(call.request.receivedAt.getTime() / 1000),
      chat: { id: chatId, type: 'channel' },
      ...(text === undefined ? {} : { text }),
      ...(caption === undefined ? {} : { caption })
    }
  }
}
