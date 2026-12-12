import { Module } from '@nestjs/common'
import type { Logger } from '@news-bot/kernel'
import { USER_KEYS, type UserKeys, UserKeysModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsRunnerModule } from '../bots/index.js'
import { LOGGER, TAVILY_API_URL } from '../nest/index.js'
import { RUNS, type Runs, RunsRunnerModule } from '../runs/index.js'
import { SEARCH_STAGE, SearchStage } from './application/search-stage.js'
import { HttpSearchers } from './infrastructure/http-searchers.js'
import { SearchStageConsumer } from './interfaces/search-stage.consumer.js'

/** The runner's search stage (record 0002): the consumer of its group's `search` queue. */
@Module({
  imports: [RunsRunnerModule, BotsRunnerModule, UserKeysModule],
  providers: [
    {
      provide: SEARCH_STAGE,
      useFactory: (runs: Runs, bots: Bots, keys: UserKeys, tavilyApiUrl: string, log: Logger) =>
        new SearchStage(runs, bots, keys, new HttpSearchers(tavilyApiUrl, log), log),
      inject: [RUNS, BOTS, USER_KEYS, TAVILY_API_URL, LOGGER]
    },
    SearchStageConsumer
  ]
})
export class SearchModule {}
