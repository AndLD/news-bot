import { Module } from '@nestjs/common'
import { RunsModule } from '@news-bot/modules/runs'
import { SearchModule } from '@news-bot/modules/search'
import { WritingModule } from '@news-bot/modules/writing'
import { PublishingModule } from '@news-bot/modules/publishing'

/** The runner's composition: the modules whose queue consumers are the stages of a run (record 0002). */
@Module({ imports: [RunsModule, SearchModule, WritingModule, PublishingModule] })
export class AppModule {}
