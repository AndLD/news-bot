import 'reflect-metadata'
import type { INestApplication, NestApplicationOptions } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { API_PREFIX } from '@news-bot/contracts'
import { AppModule } from './app.module.js'

export async function createApp(options: Pick<NestApplicationOptions, 'logger'>): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, options)
  app.setGlobalPrefix(API_PREFIX)
  app.enableShutdownHooks()
  return app
}
