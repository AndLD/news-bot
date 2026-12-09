import type { Clock } from '../ports/clock'
import type { FeedStateRepository } from '../ports/feed-state-repository'

/** The part of the logger the recording of the feed states writes to. */
export interface RecordFeedStatesLog {
  warn(fields: object, message: string): void
}

/** Records how each feed of a run fared (task 8.8). It only informs, so a failure of the store is logged and never reaches the run. */
export class RecordFeedStates {
  constructor(
    private readonly states: Pick<FeedStateRepository, 'answered' | 'failed'>,
    private readonly clock: Clock,
    private readonly log: RecordFeedStatesLog
  ) {}

  async answered(url: string, items: number): Promise<void> {
    await this.record(() => this.states.answered(url, items, this.clock.now()))
  }

  async failed(url: string, reason: string): Promise<void> {
    await this.record(() => this.states.failed(url, reason, this.clock.now()))
  }

  private async record(write: () => Promise<void>): Promise<void> {
    try {
      await write()
    } catch (error) {
      this.log.warn({ err: error }, 'how a feed fared could not be recorded')
    }
  }
}
