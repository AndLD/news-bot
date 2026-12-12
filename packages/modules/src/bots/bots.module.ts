import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, SecretCipher, SecretEncrypter } from '@news-bot/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, SECRET_CIPHER, SECRET_ENCRYPTER, TELEGRAM_API_URL } from '../nest/index.js'
import { BOT_SECRETS, BotSecrets } from './application/bot-secrets.js'
import { BOTS, Bots } from './application/bots.js'
import { DESTINATION_TOKENS, DestinationTokens } from './application/destination-tokens.js'
import { PrismaBotRepository } from './infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from './infrastructure/prisma-destination-token-repository.js'
import { TelegramTokenCheck } from './infrastructure/telegram-token-check.js'
import { BotsController } from './interfaces/bots.controller.js'

/** The API's part of the bots: their routes, and their tokens encrypted with the public key only. */
@Module({
  imports: [AccountsModule],
  controllers: [BotsController],
  providers: [
    {
      provide: BOTS,
      useFactory: (database: Database, clock: Clock) => new Bots(new PrismaBotRepository(database), clock, randomUUID),
      inject: [DATABASE, CLOCK]
    },
    {
      provide: DESTINATION_TOKENS,
      useFactory: (bots: Bots, database: Database, encrypter: SecretEncrypter | null, telegram: string, clock: Clock) =>
        new DestinationTokens(
          bots,
          new PrismaDestinationTokenRepository(database),
          encrypter,
          new TelegramTokenCheck(telegram),
          clock
        ),
      inject: [BOTS, DATABASE, SECRET_ENCRYPTER, TELEGRAM_API_URL, CLOCK]
    }
  ],
  exports: [BOTS]
})
export class BotsModule {}

/** The runner's part of the bots: their tokens, opened with the private keys. */
@Module({
  providers: [
    {
      provide: BOT_SECRETS,
      useFactory: (database: Database, cipher: SecretCipher) =>
        new BotSecrets(new PrismaDestinationTokenRepository(database), cipher),
      inject: [DATABASE, SECRET_CIPHER]
    }
  ],
  exports: [BOT_SECRETS]
})
export class BotSecretsModule {}
