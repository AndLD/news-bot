import { type DynamicModule, Module } from '@nestjs/common'
import { CLOCK, DATABASE, JOB_QUEUE, RUN_SETTINGS, SECRET_CIPHER } from '@news-bot/modules/nest'
import { PublishingModule } from '@news-bot/modules/publishing'
import { RunsRunnerModule } from '@news-bot/modules/runs'
import { SearchModule } from '@news-bot/modules/search'
import { WritingModule } from '@news-bot/modules/writing'
import type { RunnerServices } from './services.js'

/** The runner's composition: the modules whose queue consumers are the stages of a run (record 0002). */
@Module({ imports: [RunsRunnerModule, SearchModule, WritingModule, PublishingModule] })
export class AppModule {
  /** The services of the process, given to every module. */
  static register({ database, queue, clock, cipher, runSettings }: RunnerServices): DynamicModule {
    const providers = [
      { provide: DATABASE, useValue: database },
      { provide: JOB_QUEUE, useValue: queue },
      { provide: CLOCK, useValue: clock },
      { provide: SECRET_CIPHER, useValue: cipher },
      { provide: RUN_SETTINGS, useValue: runSettings }
    ]
    return { module: AppModule, global: true, providers, exports: providers.map((provider) => provider.provide) }
  }
}
