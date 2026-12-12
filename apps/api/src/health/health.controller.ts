import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common'
import { HEALTH_STATUS, type Health } from '@news-bot/contracts'
import { READINESS, type Readiness } from '../readiness.js'

@Controller()
export class HealthController {
  constructor(@Inject(READINESS) private readonly isReady: Readiness) {}

  @Get('health')
  health(): Health {
    return { status: HEALTH_STATUS.Ok }
  }

  @Get('ready')
  async ready(): Promise<Health> {
    if (!(await this.isReady())) throw new ServiceUnavailableException('The API is not ready')
    return { status: HEALTH_STATUS.Ok }
  }
}
