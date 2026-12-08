/** What stands where a secret was cleaned from a text (I-25). */
export const REDACTED = '[redacted]'

/** A Telegram token in the address of a request (`/bot<id>:<key>`), also when the text was cut short. */
const TOKEN_IN_ADDRESS = /(?<=bot)\d+:[A-Za-z0-9_-]+/g
/** A Telegram token on its own: the bot's id, a colon and a key of 30 characters or more. */
const TOKEN = /\d{6,}:[A-Za-z0-9_-]{30,}/g
/** The password of a MongoDB address, up to the last `@` of the address; it stops at a quote, so a JSON line stays whole. */
const MONGODB_PASSWORD = /(mongodb(?:\+srv)?:\/\/[^:@/\s"\\]*:)[^\s"\\]*@/g
/** A configured value shorter than this is a placeholder, and replacing it would destroy ordinary text. */
const SHORTEST_KEY = 8

/** A text with every secret in it replaced. */
export type CleanSecrets = (text: string) => string

/**
 * The one cleaning of every text that leaves the process as a log line, a stored error or a message to the admin chat: it replaces what has
 * the form of a Telegram token or of the password of a MongoDB address, and every configured key.
 */
export function secretCleaner(keys: readonly string[] = []): CleanSecrets {
  const configured = keys.filter((key) => key.length >= SHORTEST_KEY)
  return (text) =>
    configured
      .reduce((cleaned, key) => cleaned.split(key).join(REDACTED), text)
      .replace(TOKEN_IN_ADDRESS, REDACTED)
      .replace(TOKEN, REDACTED)
      .replace(MONGODB_PASSWORD, `$1${REDACTED}@`)
}
