import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock } from '@news-bot/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { BOTS, Bots } from './application/bots.js'
import { PrismaBotRepository } from './infrastructure/prisma-bot-repository.js'
import { BotsController } from './interfaces/bots.controller.js'

@Module({
  imports: [AccountsModule],
  controllers: [BotsController],
  providers: [
    {
      provide: BOTS,
      useFactory: (database: Database, clock: Clock) => new Bots(new PrismaBotRepository(database), clock, randomUUID),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [BOTS]
})
export class BotsModule {}
