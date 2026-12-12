import { BOT_STATE, botConfigurationSchema, type BotConfiguration, type BotState } from '@news-bot/contracts'
import type { Database } from '../../database/index.js'
import type { BotRepository } from '../application/bot-repository.js'
import { BOT_FAILURE, type BotFailure, type BotSummary, type StoredBot } from '../application/stored-bot.js'
import { nextVersion } from '../domain/bot-version.js'

interface BotRow {
  readonly id: string
  readonly userId: string
  readonly name: string
  readonly state: string
  readonly version: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

const stateOf = (state: string): BotState => (state === BOT_STATE.Paused ? BOT_STATE.Paused : BOT_STATE.Active)

const summaryOf = ({ id, name, state, version, updatedAt }: BotRow): BotSummary => ({
  id,
  name,
  state: stateOf(state),
  version,
  updatedAt
})

interface SecretRow {
  readonly destinationId: string
  readonly hint: string
  readonly updatedAt: Date
}

/** The hints of the tokens set: the record of a token never leaves the store through this repository. */
const TOKEN_STATUS = { destinationId: true, hint: true, updatedAt: true } as const

/** A stored configuration is read through its schema, so that a run never takes a shape the API would refuse. */
const storedBotOf = (row: BotRow, configuration: unknown, secrets: readonly SecretRow[]): StoredBot => ({
  ...summaryOf(row),
  userId: row.userId,
  createdAt: row.createdAt,
  configuration: botConfigurationSchema.parse(configuration),
  tokens: secrets.map(({ destinationId, hint, updatedAt }) => ({ destinationId, hint, updatedAt }))
})

export class PrismaBotRepository implements BotRepository {
  constructor(private readonly database: Database) {}

  async create(bot: StoredBot): Promise<void> {
    const { id, userId, name, state, version, configuration, createdAt, updatedAt } = bot
    await this.database.$transaction([
      this.database.bot.create({ data: { id, userId, name, state, version, createdAt, updatedAt } }),
      this.database.botVersion.create({
        data: { botId: bot.id, version: bot.version, configuration, createdAt: bot.createdAt }
      })
    ])
  }

  async list(userId: string): Promise<BotSummary[]> {
    const rows = await this.database.bot.findMany({ where: { userId, deletedAt: null }, orderBy: { createdAt: 'asc' } })
    return rows.map(summaryOf)
  }

  async find(userId: string, botId: string): Promise<StoredBot | null> {
    const row = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      include: { secrets: { select: TOKEN_STATUS, orderBy: { destinationId: 'asc' } } }
    })
    if (row === null) return null
    const version = await this.database.botVersion.findUniqueOrThrow({
      where: { botId_version: { botId, version: row.version } }
    })
    return storedBotOf(row, version.configuration, row.secrets)
  }

  async saveVersion(
    userId: string,
    botId: string,
    change: {
      readonly version: number
      readonly name: string
      readonly configuration: BotConfiguration
      readonly at: Date
    }
  ): Promise<StoredBot | BotFailure> {
    const version = nextVersion(change.version)
    return this.database.$transaction(async (transaction) => {
      // A conditional update: a save over a version that another save has passed changes no row (record 0002, rules 2 and 4)
      const { count } = await transaction.bot.updateMany({
        where: { id: botId, userId, deletedAt: null, version: change.version },
        data: { name: change.name, version, updatedAt: change.at }
      })
      if (count === 0) {
        const exists = await transaction.bot.count({ where: { id: botId, userId, deletedAt: null } })
        return exists === 0 ? BOT_FAILURE.NotFound : BOT_FAILURE.StaleVersion
      }
      await transaction.botVersion.create({
        data: { botId, version, configuration: change.configuration, createdAt: change.at }
      })
      // The token of a destination the new version no longer has goes with it
      const kept = change.configuration.destinations.map((destination) => destination.id)
      await transaction.botSecret.deleteMany({ where: { botId, destinationId: { notIn: kept } } })
      const row = await transaction.bot.findUniqueOrThrow({
        where: { id: botId },
        include: { secrets: { select: TOKEN_STATUS, orderBy: { destinationId: 'asc' } } }
      })
      return storedBotOf(row, change.configuration, row.secrets)
    })
  }

  async delete(userId: string, botId: string, at: Date): Promise<boolean> {
    const { count } = await this.database.bot.updateMany({
      where: { id: botId, userId, deletedAt: null },
      data: { deletedAt: at, updatedAt: at }
    })
    return count === 1
  }
}
