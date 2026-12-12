import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { runsQueue } from '@news-bot/contracts'
import type { JobQueue } from '@news-bot/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { RUNS, type Runs } from '../application/runs.js'

/** The runner's consumer of its group's `runs` queue: a schedule's tick starts a run (record 0004). */
@Injectable()
export class RunStartConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(RUNS) private readonly runs: Runs
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(runsQueue(), ({ payload }) => this.runs.startScheduled(payload.botId))
  }
}
