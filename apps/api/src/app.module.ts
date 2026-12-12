import { type DynamicModule, Module } from '@nestjs/common'
import { AccountsModule } from '@news-bot/modules/accounts'
import { AccessModule } from '@news-bot/modules/access'
import { BotsModule } from '@news-bot/modules/bots'
import { RunsModule } from '@news-bot/modules/runs'
import { SearchModule } from '@news-bot/modules/search'
import { WritingModule } from '@news-bot/modules/writing'
import { PublishingModule } from '@news-bot/modules/publishing'
import { LibraryModule } from '@news-bot/modules/library'
import { PlansModule } from '@news-bot/modules/plans'
import { NotificationsModule } from '@news-bot/modules/notifications'
import { SiteModule } from '@news-bot/modules/site'
import { OperationsModule } from '@news-bot/modules/operations'
import { HealthController } from './health/health.controller.js'
import { OpenApiController } from './http/openapi.controller.js'
import { READINESS, type Readiness } from './readiness.js'

/** The API's composition: every module whose HTTP controllers, gateway or schedules it serves (record 0002). */
@Module({
  imports: [
    AccountsModule,
    AccessModule,
    BotsModule,
    RunsModule,
    SearchModule,
    WritingModule,
    PublishingModule,
    LibraryModule,
    PlansModule,
    NotificationsModule,
    SiteModule,
    OperationsModule
  ],
  controllers: [HealthController, OpenApiController]
})
export class AppModule {
  static register(isReady: Readiness): DynamicModule {
    return { module: AppModule, providers: [{ provide: READINESS, useValue: isReady }] }
  }
}
