import { Bot } from 'grammy'

import type { AdminAccess } from '../../application/admin/admin-access'
import { AdminBotText } from './admin-bot-texts'

export interface AdminBotOptions {
  readonly token: string
  /** The address of the Telegram Bot API, with no trailing slash. */
  readonly apiUrl: string
  readonly access: Pick<AdminAccess, 'isAdministrator'>
}

/**
 * The admin bot (task 5.3): it answers `/start` and `/help` in Ukrainian, and only to a member of the admin chat; an update with no sender, or from
 * anyone else, gets no answer. The commands of the later tasks are added here.
 */
export function createAdminBot(options: AdminBotOptions): Bot {
  const bot = new Bot(options.token, { client: { apiRoot: options.apiUrl } })
  bot.use(async (context, next) => {
    const sender = context.from
    if (sender !== undefined && !sender.is_bot && (await options.access.isAdministrator(sender.id))) {
      await next()
    }
  })
  bot.command('start', (context) => context.reply(AdminBotText.Start))
  bot.command('help', (context) => context.reply(AdminBotText.Help))
  return bot
}
