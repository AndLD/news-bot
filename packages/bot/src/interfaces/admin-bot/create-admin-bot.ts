import { Bot, type Context } from 'grammy'

import type { AdminAccess } from '../../application/admin/admin-access'
import type { QueryStatistics } from '../../application/statistics/query-statistics'
import { AdminBotText } from './admin-bot-texts'
import { formatChannels, formatCounts, formatPosts, formatRuns } from './format-statistics'

/** The part of the logger the admin bot writes to. */
export interface AdminBotLog {
  error(fields: object, message: string): void
}

export interface AdminBotOptions {
  readonly token: string
  /** The address of the Telegram Bot API, with no trailing slash. */
  readonly apiUrl: string
  readonly access: Pick<AdminAccess, 'isAdministrator'>
  readonly statistics: Pick<QueryStatistics, 'counts' | 'lastRuns' | 'channelPosts' | 'recentPosts'>
  readonly log: AdminBotLog
}

/**
 * The admin bot (tasks 5.3, 5.5): it answers its commands in Ukrainian, and only to a member of the admin chat; an update with no sender, or from
 * anyone else, gets no answer. `/stats`, `/runs`, `/channels` and `/posts` show the statistics; a store that fails is answered with an apology and logged.
 */
export function createAdminBot(options: AdminBotOptions): Bot {
  const { statistics, log } = options
  const bot = new Bot(options.token, { client: { apiRoot: options.apiUrl } })
  bot.use(async (context, next) => {
    const sender = context.from
    if (sender !== undefined && !sender.is_bot && (await options.access.isAdministrator(sender.id))) {
      await next()
    }
  })

  const answer =
    (command: string, text: () => Promise<string>) =>
    async (context: Context): Promise<void> => {
      let reply: string
      try {
        reply = await text()
      } catch (error) {
        log.error({ err: error, command }, 'the admin bot could not read the statistics')
        reply = AdminBotText.Failed
      }
      await context.reply(reply)
    }

  bot.command('start', (context) => context.reply(AdminBotText.Start))
  bot.command('help', (context) => context.reply(AdminBotText.Help))
  bot.command(
    'stats',
    answer('stats', async () => formatCounts(await statistics.counts()))
  )
  bot.command(
    'runs',
    answer('runs', async () => formatRuns(await statistics.lastRuns()))
  )
  bot.command(
    'channels',
    answer('channels', async () => formatChannels(await statistics.channelPosts()))
  )
  bot.command(
    'posts',
    answer('posts', async () => formatPosts(await statistics.recentPosts()))
  )
  return bot
}
