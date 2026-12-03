/**
 * The form of a channel's address on Telegram (issue I-3): an `@username` of a public channel, or the `-100…` id of a private channel or a
 * group, which may name a topic of a forum group after a slash (`-1001234567890/42`, the shape of Telegram's message links).
 */
export const TELEGRAM_ADDRESS = /^(@[A-Za-z]\w{3,}|-100\d+(\/[1-9]\d*)?)$/

const TOPIC_SEPARATOR = '/'

/** Where on Telegram an address points: the chat, and the topic of a forum group when the address names one. */
export interface TelegramTarget {
  /** The `chat_id` of the Bot API: the `@username` or the `-100…` id. */
  readonly chatId: string
  /** The `message_thread_id` of the Bot API: the topic of a forum group; absent for its General topic and for a channel. */
  readonly topicId?: number
}

/** Splits an address of the configuration into the chat and the topic it names. */
export function parseTelegramAddress(address: string): TelegramTarget {
  const separator = address.indexOf(TOPIC_SEPARATOR)
  return separator < 0
    ? { chatId: address }
    : { chatId: address.slice(0, separator), topicId: Number(address.slice(separator + 1)) }
}

/** The parameters of the Bot API that send a message to the target: `chat_id`, and `message_thread_id` for a topic. */
export function sendParamsOf(target: TelegramTarget): Record<string, string | number> {
  return target.topicId === undefined
    ? { chat_id: target.chatId }
    : { chat_id: target.chatId, message_thread_id: target.topicId }
}
