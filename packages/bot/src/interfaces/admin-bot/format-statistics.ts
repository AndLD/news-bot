import { RunOutcome } from '../../domain/run-outcome'
import type { CountsByPeriod, ChannelPostCounts, PostSummary, RunSummary } from '../../domain/statistics'
import { StatisticsPeriod } from '../../domain/statistics'
import { STATISTICS_TIME_ZONE } from '../../domain/statistics-periods'
import { AdminBotText, PeriodLabel, StateLabel } from './admin-bot-texts'

/** The most characters of a run's error the admin bot shows. */
const ERROR_LENGTH = 200

const PERIODS = [StatisticsPeriod.Today, StatisticsPeriod.Last7Days, StatisticsPeriod.Last30Days] as const

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: STATISTICS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

/** A moment as `дд.мм, гг:хх` in Kyiv time. */
export function formatMoment(moment: Date): string {
  const part = (type: string): string =>
    timeFormat.formatToParts(moment).find((entry) => entry.type === type)?.value ?? ''
  return `${part('day')}.${part('month')}, ${part('hour')}:${part('minute')}`
}

export function formatCounts(counts: CountsByPeriod): string {
  const blocks = PERIODS.map((period) => {
    const value = counts[period]
    return [
      PeriodLabel[period],
      `Знайдено новин: ${String(value.found)}`,
      `У дописах: ${String(value.listed)}`,
      `Пропущено: ${String(value.skipped)}`,
      `Дописів опубліковано: ${String(value.published)}`,
      `Відхилено: ${String(value.rejected)}`,
      `Видалено: ${String(value.deleted)}`
    ].join('\n')
  })
  return [AdminBotText.StatsTitle, ...blocks].join('\n\n')
}

function runState(run: RunSummary): string {
  return run.outcome === RunOutcome.Succeeded
    ? StateLabel.succeeded
    : run.outcome === RunOutcome.Failed
      ? StateLabel.failed
      : StateLabel.working
}

export function formatRuns(runs: readonly RunSummary[]): string {
  if (runs.length === 0) {
    return AdminBotText.NoRuns
  }
  const entries = runs.map((run, index) =>
    [
      `${String(index + 1)}. ${formatMoment(run.startedAt)} — ${runState(run)}${run.manual ? ` (${StateLabel.manual})` : ''}`,
      `Код: ${run.id}`,
      `Вікно: ${formatMoment(run.timeWindow.from)} – ${formatMoment(run.timeWindow.to)}`,
      `Знайдено: ${String(run.found)}, взято: ${String(run.taken)}`,
      ...(run.postId === undefined ? [] : [`Допис: ${run.postId}`]),
      ...(run.error === undefined ? [] : [`Помилка: ${run.error.slice(0, ERROR_LENGTH)}`])
    ].join('\n')
  )
  return [AdminBotText.RunsTitle, ...entries].join('\n\n')
}

export function formatChannels(channels: readonly ChannelPostCounts[]): string {
  if (channels.length === 0) {
    return AdminBotText.NoChannels
  }
  const lines = channels.map(
    (entry) =>
      `${entry.channel.address} — опубліковано: ${String(entry.published)}, видалено: ${String(entry.deleted)}, пропущено: ${String(entry.missed)}`
  )
  return [AdminBotText.ChannelsTitle, ...lines].join('\n')
}

export function formatPosts(posts: readonly PostSummary[]): string {
  if (posts.length === 0) {
    return AdminBotText.NoPosts
  }
  const lines = posts.map(
    (post) =>
      `${post.id} — ${formatMoment(post.composedAt)} — новин: ${String(post.itemCount)} — ${StateLabel[post.state]}`
  )
  return [AdminBotText.PostsTitle, ...lines].join('\n')
}
