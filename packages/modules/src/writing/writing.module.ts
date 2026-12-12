import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@news-bot/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, GEMINI_SETTINGS, LOGGER } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule } from '../runs/index.js'
import { WRITING_STAGE, WritingStage } from './application/writing-stage.js'
import { WRITINGS, Writings } from './application/writings.js'
import { GeminiModels, type GeminiSettings } from './infrastructure/gemini-models.js'
import { PrismaNewsItemStore } from './infrastructure/prisma-news-item-store.js'
import { PrismaWrittenPostRepository } from './infrastructure/prisma-written-post-repository.js'
import { WritingStageConsumer } from './interfaces/writing-stage.consumer.js'

/** The runner's writing stage (record 0002): the consumer of its group's `writing` queue, and the posts it wrote for the publishing. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, UserKeysModule],
  providers: [
    {
      provide: WRITING_STAGE,
      useFactory: (
        runs: Runs,
        bots: Bots,
        keys: UserKeys,
        database: Database,
        settings: GeminiSettings,
        clock: Clock,
        log: Logger
      ) =>
        new WritingStage(
          runs,
          bots,
          keys,
          new GeminiModels(settings, log, clock),
          new PrismaNewsItemStore(database, clock),
          new PrismaWrittenPostRepository(database),
          clock,
          randomUUID,
          log
        ),
      inject: [RUNS, BOTS, USER_KEYS, DATABASE, GEMINI_SETTINGS, CLOCK, LOGGER]
    },
    {
      provide: WRITINGS,
      useFactory: (database: Database) => new Writings(new PrismaWrittenPostRepository(database)),
      inject: [DATABASE]
    },
    WritingStageConsumer
  ],
  exports: [WRITINGS]
})
export class WritingModule {}
