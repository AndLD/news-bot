import { Controller, Get } from '@nestjs/common'
import { HEALTH_STATUS, type Health } from '@news-bot/contracts'

@Controller('health')
export class HealthController {
  @Get()
  health(): Health {
    return { status: HEALTH_STATUS.Ok }
  }
}
