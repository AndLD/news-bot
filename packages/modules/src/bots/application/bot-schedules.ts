import { runsQueue } from '@news-bot/contracts'
import { RUN_TRIGGER, type JobQueue } from '@news-bot/kernel'
import { botIdOfSchedule, scheduleIdPrefix, scheduleJobsOf, type ScheduleJob } from '../domain/schedule.js'

/** What a bot's schedule needs: its times of day and its time zone; none for a bot that does not run on one. */
export interface ScheduledBot {
  readonly id: string
  readonly times: readonly string[]
  readonly timeZone: string
}

/**
 * The queue's mirror of the bots' schedules (record 0004): the store is the truth, and a save, a pause, a resume or a deletion upserts or
 * removes a bot's repeated jobs after its transaction; the API's start reconciles all of them, so a lost Redis is a restart.
 */
export class BotSchedules {
  private readonly queue = runsQueue()

  constructor(private readonly jobs: JobQueue) {}

  /** Mirrors one bot: `scheduled` is its schedule, or nothing for a paused or deleted bot. */
  async sync(botId: string, scheduled: ScheduledBot | null): Promise<void> {
    const existing = (await this.jobs.scheduleIds(this.queue)).filter((id) => id.startsWith(scheduleIdPrefix(botId)))
    await this.apply(existing, scheduled === null ? [] : [scheduled])
  }

  /** Mirrors every bot: the repeated jobs of the active bots, and none of any other. */
  async reconcile(active: readonly ScheduledBot[]): Promise<void> {
    await this.apply(await this.jobs.scheduleIds(this.queue), active)
  }

  private async apply(existing: readonly string[], bots: readonly ScheduledBot[]): Promise<void> {
    const wanted = bots.flatMap((bot) => scheduleJobsOf(bot.id, bot.times).map((job) => ({ bot, job })))
    const ids = new Set(wanted.map(({ job }) => job.id))
    for (const id of existing.filter((id) => !ids.has(id))) await this.jobs.unschedule(this.queue, id)
    for (const { bot, job } of wanted) await this.upsert(bot, job)
  }

  private upsert(bot: ScheduledBot, job: ScheduleJob): Promise<void> {
    return this.jobs.schedule(
      this.queue,
      job.id,
      { cron: job.cron, timeZone: bot.timeZone },
      { botId: botIdOfSchedule(job.id), trigger: RUN_TRIGGER.Scheduled }
    )
  }
}
