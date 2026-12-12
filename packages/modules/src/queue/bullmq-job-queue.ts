import {
  PassingFailure,
  type ConsumeOptions,
  type DeadLetter,
  type Delivery,
  type JobQueue,
  type QueueDefinition,
  type RetryPolicy,
  type Schedule,
  type SendOptions
} from '@news-bot/kernel'
import { Queue, UnrecoverableError, Worker, type Job, type JobsOptions, type MinimalJob } from 'bullmq'
import { Redis } from 'ioredis'

const DAY_SECONDS = 24 * 60 * 60
/** Completed jobs stay a day (their result is in the store), failed ones 30: they are the dead letters (record 0004). */
const KEPT = { removeOnComplete: { age: DAY_SECONDS }, removeOnFail: { age: 30 * DAY_SECONDS } }
/** The name of every job: a queue holds one kind. */
const JOB_NAME = 'job'
const BACKOFF = 'exponential-of-passing-failures'

const retrying = (retry?: RetryPolicy): JobsOptions =>
  retry ? { attempts: retry.attempts, backoff: { type: BACKOFF, delay: retry.backoffMs } } : {}

// BullMQ calls it with every argument of its type, which marks them optional
function waitBeforeRetry(attemptsMade: number, _type?: string, error?: Error, job?: MinimalJob): number {
  if (error instanceof PassingFailure && error.retryAfterMs !== undefined) return error.retryAfterMs
  const backoff = job?.opts.backoff
  const base = typeof backoff === 'object' ? (backoff.delay ?? 0) : 0
  return base * 2 ** (attemptsMade - 1)
}

async function deliver<Payload>(
  definition: QueueDefinition<Payload>,
  handle: (delivery: Delivery<Payload>) => Promise<void>,
  job: Job
): Promise<void> {
  try {
    const payload = definition.parse(job.data)
    await handle({ id: job.id ?? '', payload, attempt: job.attemptsMade + 1 })
  } catch (error) {
    if (error instanceof PassingFailure) throw error
    throw new UnrecoverableError(error instanceof Error ? error.message : String(error))
  }
}

/** The adapter of `JobQueue` on BullMQ and Redis: the only code that imports them (record 0004). */
export class BullMqJobQueue implements JobQueue {
  private readonly connection: Redis
  private readonly queues = new Map<string, Queue>()
  private readonly workers: Worker[] = []

  /** `prefix` separates the keys of one service, or of one test worker, on a shared Redis. */
  constructor(
    url: string,
    private readonly prefix = 'news-bot'
  ) {
    // A worker blocks on Redis until a job comes, so its requests have no limit of retries
    this.connection = new Redis(url, { maxRetriesPerRequest: null })
  }

  async send<Payload>(definition: QueueDefinition<Payload>, payload: Payload, options: SendOptions): Promise<void> {
    await this.queue(definition.name).add(JOB_NAME, payload, {
      jobId: options.id,
      ...(options.delayMs !== undefined && { delay: options.delayMs }),
      ...retrying(options.retry),
      ...KEPT
    })
  }

  async schedule<Payload>(
    definition: QueueDefinition<Payload>,
    id: string,
    { cron, timeZone }: Schedule,
    payload: Payload,
    retry?: RetryPolicy
  ): Promise<void> {
    await this.queue(definition.name).upsertJobScheduler(
      id,
      { pattern: cron, tz: timeZone },
      { name: JOB_NAME, data: payload, opts: { ...retrying(retry), ...KEPT } }
    )
  }

  async unschedule(definition: QueueDefinition<unknown>, id: string): Promise<void> {
    await this.queue(definition.name).removeJobScheduler(id)
  }

  async scheduleIds(definition: QueueDefinition<unknown>): Promise<string[]> {
    const schedulers = await this.queue(definition.name).getJobSchedulers()
    return schedulers.map((scheduler) => scheduler.key)
  }

  async consume<Payload>(
    definition: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    { concurrency = 1 }: ConsumeOptions = {}
  ): Promise<void> {
    const worker = new Worker(definition.name, (job) => deliver(definition, handle, job), {
      connection: this.connection,
      prefix: this.prefix,
      concurrency,
      settings: { backoffStrategy: waitBeforeRetry }
    })
    this.workers.push(worker)
    await worker.waitUntilReady()
  }

  async deadLetters(definition: QueueDefinition<unknown>): Promise<DeadLetter[]> {
    const failed = await this.queue(definition.name).getFailed()
    return failed.map((job) => ({ id: job.id ?? '', payload: job.data as unknown, reason: job.failedReason }))
  }

  async close(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.close()))
    await Promise.all([...this.queues.values()].map((queue) => queue.close()))
    await this.connection.quit()
  }

  private queue(name: string): Queue {
    const existing = this.queues.get(name)
    if (existing) return existing
    const queue = new Queue(name, { connection: this.connection, prefix: this.prefix })
    this.queues.set(name, queue)
    return queue
  }
}
