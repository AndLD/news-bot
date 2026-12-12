import { BOT_STATE, type CreateBot, type UpdateBot } from '@news-bot/contracts'
import { type Clock, failed, type Result, succeeded } from '@news-bot/kernel'
import { FIRST_VERSION, type OwnerDefaults, withOwnerDefaults } from '../domain/bot-version.js'
import type { BotRepository } from './bot-repository.js'
import { BOT_FAILURE, type BotFailure, type BotSummary, type StoredBot } from './stored-bot.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The owner of a request: the signed-in user. */
export interface BotOwner extends OwnerDefaults {
  readonly id: string
}

/** The token of `Bots` among the providers. */
export const BOTS = Symbol('Bots')

/** The facade of the bots module: a user's bots, each change of one checked against its owner and its version. */
export class Bots {
  constructor(
    private readonly repository: BotRepository,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  list(owner: BotOwner): Promise<BotSummary[]> {
    return this.repository.list(owner.id)
  }

  async create(owner: BotOwner, request: CreateBot): Promise<StoredBot> {
    const at = this.clock.now()
    const bot: StoredBot = {
      id: this.newId(),
      userId: owner.id,
      name: request.name,
      state: BOT_STATE.Active,
      version: FIRST_VERSION,
      configuration: withOwnerDefaults(request.configuration, owner),
      tokens: [],
      createdAt: at,
      updatedAt: at
    }
    await this.repository.create(bot)
    return bot
  }

  async read(owner: BotOwner, botId: string): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    const bot = UUID.test(botId) ? await this.repository.find(owner.id, botId) : null
    return bot === null ? failed(BOT_FAILURE.NotFound) : succeeded(bot)
  }

  async update(owner: BotOwner, botId: string, request: UpdateBot): Promise<Result<StoredBot, BotFailure>> {
    if (!UUID.test(botId)) return failed(BOT_FAILURE.NotFound)
    const saved = await this.repository.saveVersion(owner.id, botId, { ...request, at: this.clock.now() })
    return typeof saved === 'string' ? failed(saved) : succeeded(saved)
  }

  async delete(owner: BotOwner, botId: string): Promise<Result<true, typeof BOT_FAILURE.NotFound>> {
    const deleted = UUID.test(botId) && (await this.repository.delete(owner.id, botId, this.clock.now()))
    return deleted ? succeeded(true) : failed(BOT_FAILURE.NotFound)
  }
}
