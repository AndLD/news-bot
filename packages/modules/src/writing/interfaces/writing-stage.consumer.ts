import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { stageQueue } from '@news-bot/contracts'
import { type JobQueue, STAGE } from '@news-bot/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { STAGE_RETRY } from '../../runs/index.js'
import { WRITING_STAGE, type WritingStage } from '../application/writing-stage.js'

/** The runner's consumer of its group's `writing` queue (record 0004). */
@Injectable()
export class WritingStageConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(WRITING_STAGE) private readonly stage: WritingStage
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(stageQueue(STAGE.Writing), ({ payload, attempt }) =>
      this.stage.handle(payload.runId, attempt >= STAGE_RETRY[STAGE.Writing].attempts)
    )
  }
}
