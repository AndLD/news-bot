import type { BotConfiguration } from '@news-bot/contracts'
import type { BotFailure, BotSummary, StoredBot } from './stored-bot.js'

/** The store of the bots; every query is of one user's bots that are not deleted. */
export interface BotRepository {
  /** Saves a new bot and its first version together. */
  create(bot: StoredBot): Promise<void>
  list(userId: string): Promise<BotSummary[]>
  find(userId: string, botId: string): Promise<StoredBot | null>
  /** Saves the next version over `version` only if it is still the newest. */
  saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name: string
      readonly configuration: BotConfiguration
      readonly at: Date
    }
  ): Promise<StoredBot | BotFailure>
  /** Marks a bot deleted; false when the user has no such bot. */
  delete(userId: string, botId: string, at: Date): Promise<boolean>
}
