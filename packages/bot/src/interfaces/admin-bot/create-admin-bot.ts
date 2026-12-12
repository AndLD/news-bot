import { Bot, type CommandContext, type Context } from 'grammy'

import type { AdminAccess } from '../../application/admin/admin-access'
import type { ClearRun } from '../../application/clearing/clear-run'
import { DeleteOutcome, type DeleteResult } from '../../application/post/delete-post'
import type { ScheduleSwitch } from '../../application/schedule/schedule-switch'
import { SwitchOutcome } from '../../application/schedule/schedule-switch'
import type { ScheduleTimes } from '../../application/schedule/schedule-times'
import type { RunBreakdowns } from '../../application/search/run-breakdowns'
import type { SearchRunner } from '../../application/search/search-runner'
import type { OutletSwitch } from '../../application/outlets/outlet-switch'
import type { FindFeeds } from '../../application/outlets/find-feeds'
import type { ManageFeeds } from '../../application/outlets/manage-feeds'
import type { SearchSources } from '../../application/search/search-sources'
import type { QueryStatistics } from '../../application/statistics/query-statistics'
import { RunTrigger } from '../../domain/run-trigger'
import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import { AdminBotText } from './admin-bot-texts'
import { cleanSentText } from './clean-sent-text'
import { formatBreakdown, formatBreakdownHelp } from './format-breakdown'
import { formatClearResult } from './format-clear-result'
import { formatFeedChange, formatFeeds, formatFeedSearch } from './format-feeds'
import { formatResendResult } from './format-resend-result'
import { formatRunResult } from './format-run-result'
import { formatSchedule, formatTimesChange, formatTimesReset } from './format-schedule'
import { formatOutlets, formatOutletSwitch } from './format-outlets'
import { formatSourceReset, formatSources, formatSourceSwitch } from './format-sources'
import { formatChannels, formatCounts, formatPosts, formatRuns } from './format-statistics'
import { splitMessage } from './split-message'

/** The argument of `/schedule` that brings the times of the environment file back, and the action of `/source` that brings the file's state back. */
const RESET_ARGUMENT = 'reset'

/** The argument of `/feeds` that searches the feeds. */
const FIND_ARGUMENT = 'find'

/** The argument of `/breakdown` that explains its counts. */
const HELP_ARGUMENT = 'help'

/** The argument of `/clear <run id>` that clears the run it showed before. */
const CONFIRM_ARGUMENT = 'confirm'

/** The actions of `/source <action> <id>` that switch a source. */
const SOURCE_SWITCHES: Readonly<Record<string, boolean>> = { on: true, off: false }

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
  /** Deletes a post; undefined when nothing started, because a run is being cleared. */
  readonly deletePost: { delete(postId: string): Promise<DeleteResult> | undefined }
  readonly scheduleSwitch: Pick<ScheduleSwitch, 'pause' | 'resume' | 'isPaused'>
  readonly scheduleTimes: Pick<ScheduleTimes, 'current' | 'set' | 'reset'>
  readonly runner: Pick<SearchRunner, 'start' | 'resend' | 'clear'>
  readonly clearRun: Pick<ClearRun, 'show'>
  readonly breakdowns: Pick<RunBreakdowns, 'of'>
  /** The names of the excluding groups of the search criteria, which `/breakdown help` names. */
  readonly excludedGroups: readonly string[]
  readonly sources: Pick<SearchSources, 'states' | 'switchTo' | 'reset'>
  readonly outlets: Pick<OutletSwitch, 'list' | 'switchTo'>
  readonly feeds: Pick<ManageFeeds, 'list' | 'add' | 'remove'>
  readonly findFeeds: Pick<FindFeeds, 'all'>
  readonly log: AdminBotLog
  /** The cleaning of secrets with the configured keys; without one, only the forms of a token and of a password are cleaned. */
  readonly clean?: CleanSecrets
}

/**
 * The admin bot (tasks 5.3, 5.5): it answers its commands in Ukrainian, and only to a member of the admin chat; an update with no sender, or from
 * anyone else, gets no answer. `/stats`, `/runs`, `/channels` and `/posts` show the statistics, and `/delete <post id>` takes a post down from every
 * channel (task 5.6), and `/resend <post id>` sends again a post that reached no channel, or the rest of one a channel got only part of (I-33), answering when it is done (task 6.12); `/pause` and `/resume` switch the schedule, and `/run` starts a run now and answers again when it ends (task 6.5);
 * `/schedule` shows the times of the schedule, `/schedule <times>` changes them and `/schedule reset` brings `SEARCH_SCHEDULE` back (task 6.9);
 * `/breakdown [run id]` shows what became of the candidates of the last run, or of the run named, by topic (issue I-11), and
 * `/breakdown help` what each of its counts means (task 6.15); `/sources` lists the
 * sources of the search, `/source on|off <id>` switches one over the sources file and `/source reset <id>` brings the file's state back
 * (task 8.1); `/outlets` lists the outlets the runs found and `/outlet on|off <domain>` switches one (task 8.5); `/feeds` lists the feeds,
 * `/feeds add <address>` and `/feeds remove <domain>` change them and `/feeds find` searches them, answering again when it ends (task 8.8);
 * `/clear <run id>` shows what a run left and `/clear <run id> confirm` deletes it (task 6.17); a store that fails is answered with an apology and logged.
 */
export function createAdminBot(options: AdminBotOptions): Bot {
  const { statistics, log, deletePost, scheduleSwitch, scheduleTimes, runner, breakdowns, sources, outlets } = options
  const bot = new Bot(options.token, { client: { apiRoot: options.apiUrl } })
  cleanSentText(bot.api, options.clean ?? secretCleaner())
  bot.use(async (context, next) => {
    const sender = context.from
    if (sender !== undefined && !sender.is_bot && (await options.access.isAdministrator(sender.id))) {
      await next()
    }
  })

  const answer =
    (command: string, text: (context: CommandContext<Context>) => Promise<string>) =>
    async (context: CommandContext<Context>): Promise<void> => {
      let reply: string
      try {
        reply = await text(context)
      } catch (error) {
        log.error({ err: error, command }, 'the admin bot could not answer a command')
        reply = AdminBotText.Failed
      }
      for (const message of splitMessage(reply)) {
        await context.reply(message)
      }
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
    'breakdown',
    answer('breakdown', async (context) => {
      const argument = context.match.trim()
      if (argument.toLowerCase() === HELP_ARGUMENT) {
        return formatBreakdownHelp(options.excludedGroups)
      }
      return formatBreakdown(await breakdowns.of(argument === '' ? undefined : argument))
    })
  )
  bot.command(
    'channels',
    answer('channels', async () => formatChannels(await statistics.channelPosts()))
  )
  bot.command(
    'posts',
    answer('posts', async () => formatPosts(await statistics.recentPosts()))
  )
  bot.command(
    'delete',
    answer('delete', async (context) => {
      const postId = context.match.trim().toUpperCase()
      if (postId === '' || /\s/.test(postId)) {
        return AdminBotText.DeleteUsage
      }
      const result = await deletePost.delete(postId)
      if (result === undefined) {
        return AdminBotText.DeleteBusy
      }
      switch (result.outcome) {
        case DeleteOutcome.Deleted:
          return AdminBotText.PostDeleted(postId)
        case DeleteOutcome.AlreadyDeleted:
          return AdminBotText.PostAlreadyDeleted(postId)
        case DeleteOutcome.NotFound:
          return AdminBotText.PostNotFound(postId)
        case DeleteOutcome.NotPublished:
          return AdminBotText.PostNotPublished(postId)
        case DeleteOutcome.Failed:
          return AdminBotText.PostDeleteFailed(postId, result.failures.length)
      }
    })
  )
  // Awaited, unlike a run: no other command changes the store meanwhile
  bot.command(
    'clear',
    answer('clear', async (context) => {
      const [runId = '', action, ...rest] = context.match.trim().split(/\s+/)
      const administratorId = context.from?.id
      const isConfirmed = action?.toLowerCase() === CONFIRM_ARGUMENT
      if (runId === '' || administratorId === undefined || rest.length > 0 || (action !== undefined && !isConfirmed)) {
        return AdminBotText.ClearUsage
      }
      if (!isConfirmed) {
        return formatClearResult(await options.clearRun.show(administratorId, runId))
      }
      try {
        const result = await runner.clear(administratorId, runId)
        return result === undefined ? AdminBotText.ClearBusy : formatClearResult(result)
      } catch (error) {
        log.error({ err: error, command: 'clear', administratorId, runId }, 'a search run could not be cleared')
        return AdminBotText.ClearFailed(runId)
      }
    })
  )
  // The resend is not awaited, like a run, so the bot keeps answering while the model writes and checks the post
  bot.command('resend', async (context) => {
    const postId = context.match.trim().toUpperCase()
    if (postId === '' || /\s/.test(postId)) {
      await context.reply(AdminBotText.ResendUsage)
      return
    }
    const working = runner.resend(postId)
    if (working === undefined) {
      await context.reply(AdminBotText.ResendBusy)
      return
    }
    void working
      .then(
        (result) => formatResendResult(postId, result),
        (error: unknown) => {
          log.error({ err: error, command: 'resend', postId }, 'a post could not be sent again')
          return AdminBotText.ResendFailed(postId)
        }
      )
      .then((text) => context.reply(text))
      .catch((error: unknown) => {
        log.error({ err: error, command: 'resend' }, 'the admin bot could not report the end of a resend')
      })
  })
  bot.command(
    'pause',
    answer('pause', async () =>
      (await scheduleSwitch.pause()) === SwitchOutcome.Changed ? AdminBotText.Paused : AdminBotText.AlreadyPaused
    )
  )
  bot.command(
    'resume',
    answer('resume', async () =>
      (await scheduleSwitch.resume()) === SwitchOutcome.Changed ? AdminBotText.Resumed : AdminBotText.AlreadyRunning
    )
  )
  bot.command(
    'schedule',
    answer('schedule', async (context) => {
      const argument = context.match.trim()
      if (argument === '') {
        return formatSchedule(await scheduleTimes.current(), await scheduleSwitch.isPaused())
      }
      if (argument.toLowerCase() === RESET_ARGUMENT) {
        return formatTimesReset(await scheduleTimes.reset())
      }
      return formatTimesChange(await scheduleTimes.set(argument), await scheduleSwitch.isPaused())
    })
  )
  bot.command(
    'sources',
    answer('sources', async () => formatSources(await sources.states()))
  )
  bot.command(
    'source',
    answer('source', async (context) => {
      const [action = '', sourceId, ...rest] = context.match.trim().toLowerCase().split(/\s+/)
      if (sourceId === undefined || rest.length > 0) {
        return AdminBotText.SourceUsage
      }
      if (action === RESET_ARGUMENT) {
        return formatSourceReset(await sources.reset(sourceId))
      }
      const enabled = SOURCE_SWITCHES[action]
      return enabled === undefined
        ? AdminBotText.SourceUsage
        : formatSourceSwitch(await sources.switchTo(sourceId, enabled))
    })
  )
  bot.command(
    'outlets',
    answer('outlets', async () => formatOutlets(await outlets.list()))
  )
  bot.command(
    'outlet',
    answer('outlet', async (context) => {
      const [action = '', domain, ...rest] = context.match.trim().toLowerCase().split(/\s+/)
      const enabled = SOURCE_SWITCHES[action]
      return domain === undefined || rest.length > 0 || enabled === undefined
        ? AdminBotText.OutletUsage
        : formatOutletSwitch(await outlets.switchTo(domain, enabled))
    })
  )
  const manageFeeds = answer('feeds', async (context) => {
    const [action = '', target, ...rest] = context.match.trim().split(/\s+/)
    if (action === '') {
      return formatFeeds(await options.feeds.list())
    }
    if (target === undefined || rest.length > 0) {
      return AdminBotText.FeedsUsage
    }
    switch (action.toLowerCase()) {
      case 'add':
        return formatFeedChange(await options.feeds.add(target))
      case 'remove':
        return formatFeedChange(await options.feeds.remove(target))
      default:
        return AdminBotText.FeedsUsage
    }
  })
  bot.command('feeds', async (context) => {
    if (context.match.trim().toLowerCase() !== FIND_ARGUMENT) {
      await manageFeeds(context)
      return
    }
    // Like a run, the search is not awaited: its end is a second answer
    const ended = options.findFeeds.all().then(formatFeedSearch, (error: unknown) => {
      log.error({ err: error, command: 'feeds' }, 'the feeds could not be searched')
      return AdminBotText.Failed
    })
    await context.reply(AdminBotText.FeedSearchStarted)
    void ended
      .then((text) => context.reply(text))
      .catch((error: unknown) => {
        log.error({ err: error, command: 'feeds' }, 'the admin bot could not report the end of a feed search')
      })
  })
  // The run is not awaited, so the bot keeps answering while it works; its end is a second answer
  bot.command('run', async (context) => {
    const working = runner.start(RunTrigger.Manual)
    if (working === undefined) {
      await context.reply(AdminBotText.RunAlreadyWorking)
      return
    }
    const ended = working.then(formatRunResult, (error: unknown) => {
      log.error({ err: error, command: 'run' }, 'a manual search run could not be recorded')
      return AdminBotText.RunNotRecorded
    })
    await context.reply(AdminBotText.RunStarted)
    void ended
      .then((text) => context.reply(text))
      .catch((error: unknown) => {
        log.error({ err: error, command: 'run' }, 'the admin bot could not report the end of a manual run')
      })
  })
  return bot
}
