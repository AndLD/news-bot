import 'reflect-metadata'
import { Global, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import type { BotConfiguration } from '@news-bot/contracts'
import { AccessTokenAuthenticator, AUTHENTICATOR } from '../../src/accounts/index.js'
import { SIGN_IN, SignIn } from '../../src/accounts/application/sign-in.js'
import {
  BOT_FAILURE,
  BOT_SECRETS,
  BotSecrets,
  BotSecretsModule,
  BOTS,
  Bots,
  BotsModule,
  DESTINATION_TOKENS,
  DestinationTokens,
  type BotFailure,
  type BotSummary,
  type StoredBot
} from '../../src/bots/index.js'
import type { BotRepository } from '../../src/bots/application/bot-repository.js'
import { withOwnerDefaults } from '../../src/bots/domain/bot-version.js'
import { BotsController } from '../../src/bots/interfaces/bots.controller.js'
import { createDatabase } from '../../src/database/index.js'
import { CLOCK, DATABASE, SECRET_CIPHER, SECRET_ENCRYPTER, TELEGRAM_API_URL } from '../../src/nest/index.js'
import { API_KEYS, ApiKeys, USER_KEYS, UserKeys, UserKeysModule } from '../../src/accounts/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { MemoryTokens } from '../support/memory-tokens.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  language: 'en',
  timeZone: 'Europe/London',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')

/** Accepts every token, as Telegram would a good one. */
const acceptAll = { isAccepted: () => Promise.resolve(true) }

/** The store of the bots in memory, with the rules of the repository's port. */
class MemoryBots implements BotRepository {
  readonly bots = new Map<string, StoredBot & { deleted?: boolean }>()

  create(bot: StoredBot): Promise<void> {
    this.bots.set(bot.id, bot)
    return Promise.resolve()
  }

  list(userId: string): Promise<BotSummary[]> {
    return Promise.resolve(
      [...this.bots.values()]
        .filter((bot) => bot.userId === userId && !bot.deleted)
        .map(({ id, name, state, version, updatedAt }) => ({ id, name, state, version, updatedAt }))
    )
  }

  find(userId: string, botId: string): Promise<StoredBot | null> {
    const bot = this.bots.get(botId)
    return Promise.resolve(bot && bot.userId === userId && !bot.deleted ? bot : null)
  }

  async saveVersion(
    userId: string,
    botId: string,
    change: { version: number; name: string; configuration: BotConfiguration; at: Date }
  ): Promise<StoredBot | BotFailure> {
    const bot = await this.find(userId, botId)
    if (bot === null) return BOT_FAILURE.NotFound
    if (bot.version !== change.version) return BOT_FAILURE.StaleVersion
    const saved = {
      ...bot,
      name: change.name,
      configuration: change.configuration,
      version: bot.version + 1,
      updatedAt: change.at
    }
    this.bots.set(botId, saved)
    return saved
  }

  async delete(userId: string, botId: string): Promise<boolean> {
    const bot = await this.find(userId, botId)
    if (bot !== null) this.bots.set(botId, { ...bot, deleted: true })
    return bot !== null
  }
}

const withoutDefaults = Object.fromEntries(
  Object.entries(ownerConfiguration).filter(([key]) => key !== 'language' && key !== 'timeZone')
) as Omit<BotConfiguration, 'language' | 'timeZone'>

function botsOf(repository = new MemoryBots()): Bots {
  return new Bots(repository, { now: () => at }, () => BOT_ID)
}

describe('the bots', () => {
  it("give a new bot its user's language and time zone where its configuration names none", async () => {
    const bot = await botsOf().create(ANN, { name: 'News', configuration: withoutDefaults })

    expect(bot).toMatchObject({ id: BOT_ID, userId: ANN.id, state: 'active', version: 1, createdAt: at, updatedAt: at })
    expect(bot.configuration).toMatchObject({ language: 'en', timeZone: 'Europe/London' })
    expect(withOwnerDefaults({ language: 'uk', timeZone: 'Europe/Kyiv' }, ANN)).toEqual({
      language: 'uk',
      timeZone: 'Europe/Kyiv'
    })
  })

  it('find, save and delete only a bot of the user, by an id that is a UUID', async () => {
    const bots = botsOf()
    await bots.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const bob = { ...ANN, id: '00000000-0000-4000-8000-00000000000b' }
    const save = { name: 'Renamed', version: 1, configuration: ownerConfiguration }

    expect(await bots.read(bob, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.read(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.update(ANN, 'not-a-uuid', save)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.delete(ANN, 'not-a-uuid')).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.update(ANN, BOT_ID, save)).toMatchObject({ ok: true, value: { version: 2, name: 'Renamed' } })
    expect(await bots.update(ANN, BOT_ID, save)).toEqual({ ok: false, error: 'stale-version' })
    expect(await bots.delete(bob, BOT_ID)).toEqual({ ok: false, error: 'not-found' })
    expect(await bots.delete(ANN, BOT_ID)).toEqual({ ok: true, value: true })
    expect(await bots.list(ANN)).toEqual([])
  })
})

describe('the controller of the bots', () => {
  it('answers by the contract, and turns a failure into its HTTP error', async () => {
    const bots = botsOf()
    const controller = new BotsController(
      bots,
      new DestinationTokens(bots, new MemoryTokens(), null, acceptAll, { now: () => at })
    )
    const created = await controller.create(ANN, { name: 'News', configuration: ownerConfiguration })
    const save = { name: 'Renamed', version: 1, configuration: ownerConfiguration }

    expect(created).toMatchObject({ id: BOT_ID, createdAt: at.toISOString(), updatedAt: at.toISOString() })
    expect(created).not.toHaveProperty('userId')
    expect(created.tokens).toEqual([])
    expect(await controller.list(ANN)).toEqual({
      bots: [{ id: BOT_ID, name: 'News', state: 'active', version: 1, updatedAt: at.toISOString() }]
    })
    expect(await controller.read(ANN, BOT_ID)).toEqual(created)
    expect(await controller.update(ANN, BOT_ID, save)).toMatchObject({ version: 2 })
    await expect(controller.update(ANN, BOT_ID, save)).rejects.toMatchObject({ status: 409 })
    await expect(controller.read(ANN, 'x')).rejects.toMatchObject({ status: 404 })
    expect(await controller.delete(ANN, BOT_ID)).toEqual({ deleted: true })
    await expect(controller.delete(ANN, BOT_ID)).rejects.toMatchObject({ status: 404 })
  })
})

describe('the Nest modules of the bots and the accounts', () => {
  it("make their facades from the services of the process, the API's and the runner's", async () => {
    @Global()
    @Module({
      providers: [
        { provide: DATABASE, useValue: createDatabase('postgresql://nobody@localhost:9/none') },
        { provide: CLOCK, useValue: { now: () => at } },
        { provide: AUTHENTICATOR, useValue: new AccessTokenAuthenticator('') },
        { provide: SECRET_ENCRYPTER, useValue: new FakeCipher() },
        { provide: SECRET_CIPHER, useValue: new FakeCipher() },
        { provide: TELEGRAM_API_URL, useValue: 'http://localhost:9' }
      ],
      exports: [DATABASE, CLOCK, AUTHENTICATOR, SECRET_ENCRYPTER, SECRET_CIPHER, TELEGRAM_API_URL]
    })
    class Services {}
    @Module({ imports: [Services, BotsModule, BotSecretsModule, UserKeysModule] })
    class Root {}
    const quiet: Pick<NestApplicationContextOptions, 'logger'> = { logger: false }

    const context = await NestFactory.createApplicationContext(Root, quiet)

    expect(context.get(BOTS)).toBeInstanceOf(Bots)
    expect(context.get(SIGN_IN, { strict: false })).toBeInstanceOf(SignIn)
    expect(context.get(DESTINATION_TOKENS, { strict: false })).toBeInstanceOf(DestinationTokens)
    expect(context.get(API_KEYS, { strict: false })).toBeInstanceOf(ApiKeys)
    expect(context.get(BOT_SECRETS)).toBeInstanceOf(BotSecrets)
    expect(context.get(USER_KEYS)).toBeInstanceOf(UserKeys)
    await context.close()
  })
})
