import 'reflect-metadata'
import type { INestApplication, NestApplicationOptions } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { API_PREFIX } from '@news-bot/contracts'
import { AppModule } from './app.module.js'
import { ApiExceptionFilter } from './http/api-exception.filter.js'

/** What every API app has: the prefix of its routes, the one shape of its errors, a clean stop. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new ApiExceptionFilter())
  app.enableShutdownHooks()
}

export async function createApp(options: Pick<NestApplicationOptions, 'logger'>): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, options)
  configureApp(app)
  return app
}
