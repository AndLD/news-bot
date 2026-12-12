import type { BotConfiguration, BotState } from '@news-bot/contracts'

/** A user's bot as the store holds it, with the newest version of its configuration. */
export interface StoredBot {
  readonly id: string
  readonly userId: string
  readonly name: string
  readonly state: BotState
  readonly version: number
  readonly configuration: BotConfiguration
  readonly createdAt: Date
  readonly updatedAt: Date
}

export type BotSummary = Omit<StoredBot, 'userId' | 'configuration' | 'createdAt'>

/** Why a change of a bot did not happen. */
export const BOT_FAILURE = {
  /** No bot of this id belongs to the user (another user's bot is not told apart from none). */
  NotFound: 'not-found',
  /** The save named a version that is no longer the newest: another tab or device saved meanwhile. */
  StaleVersion: 'stale-version'
} as const
export type BotFailure = (typeof BOT_FAILURE)[keyof typeof BOT_FAILURE]
