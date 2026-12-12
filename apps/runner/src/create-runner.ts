import 'reflect-metadata'
import type { INestApplicationContext } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js'
import { AppModule } from './app.module.js'

export async function createRunner(
  options: Pick<NestApplicationContextOptions, 'logger'>
): Promise<INestApplicationContext> {
  const runner = await NestFactory.createApplicationContext(AppModule, options)
  runner.enableShutdownHooks()
  return runner
}
