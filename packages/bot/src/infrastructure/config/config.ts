import type { LogLevel } from '../logger/log-level'

/** The configuration of the process, read from the environment by `loadConfig` (stack §3: validated at the boundary). */
export interface Config {
  readonly telegram: {
    /** The token of the bot that publishes the posts to the channels. */
    readonly publisherToken: string
    /** The token of the admin bot. */
    readonly adminToken: string
    /** The admin chat: its members are the administrators. */
    readonly adminChatId: number
    /** The channels every post is published to, each an @username or a -100… id. */
    readonly channels: readonly string[]
    /** The address of the Telegram Bot API, with no trailing slash. */
    readonly apiUrl: string
  }
  readonly mongodb: { readonly uri: string }
  readonly tavily: { readonly apiKey: string; readonly apiUrl: string }
  readonly gemini: {
    readonly apiKey: string
    readonly model: string
    /** The model asked when the first one is not available (I-15); undefined for none. */
    readonly fallbackModel: string | undefined
    readonly apiUrl: string
  }
  readonly search: {
    /** The times of day of the search runs, HH:MM in Kyiv time. */
    readonly schedule: readonly string[]
    /** The look-back limit: the longest time window of a run, in hours. */
    readonly lookBackHours: number
  }
  readonly post: {
    /** The news limit: the most news items one post lists. */
    readonly newsLimit: number
  }
  readonly retention: {
    /** Whether posts are deleted once older than the retention period. */
    readonly enabled: boolean
    /** The retention period, in days. */
    readonly days: number
  }
  readonly candidates: {
    /** Whether each search run records its candidates and what became of them (issue I-11). */
    readonly recording: boolean
    /** Whether the records older than `cleanupDays` are deleted. */
    readonly cleanupEnabled: boolean
    /** The age of the records the clean-up deletes, in days. */
    readonly cleanupDays: number
  }
  /** The paths of the files the owner edits. */
  readonly files: {
    readonly searchCriteria: string
    readonly topics: string
    readonly postTemplate: string
    readonly languageRules: string
    /** The sources of the news search (task 8.1). */
    readonly sources: string
  }
  readonly logLevel: LogLevel
}
