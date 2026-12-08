import { BreakdownOutcome, type BreakdownResult } from '../../application/search/run-breakdowns'
import type { BreakdownCounts, TopicBreakdown } from '../../domain/run-breakdown'
import { isFixedItemGroup } from '../../domain/search-criteria'
import { placementKeyOf } from '../../domain/topic-placement'
import { AdminBotText } from './admin-bot-texts'
import { failedFixedItemsLine } from './format-fixed-items'
import { failedSourcesLine } from './format-sources'
import { formatMoment } from './format-statistics'

/** The most characters of the reason a source failed that the answer shows. */
const REASON_LENGTH = 100

/**
 * The answer to `/breakdown`: for each topic of the search, what became of its candidates and how many each source found, then the totals of
 * the run, the sources that failed in it, the fixed items it left out (task 8.6) and the command that explains the counts (task 6.15).
 */
export function formatBreakdown(result: BreakdownResult): string {
  switch (result.outcome) {
    case BreakdownOutcome.NoRun:
      return AdminBotText.BreakdownNoRun
    case BreakdownOutcome.NotFound:
      return AdminBotText.BreakdownRunNotFound(result.runId)
    case BreakdownOutcome.Found: {
      const title = AdminBotText.BreakdownTitle(result.run.id, formatMoment(result.run.startedAt))
      const failed = [
        ...optional(
          'failedSources' in result.run ? failedSourcesLine(result.run.failedSources, REASON_LENGTH) : undefined
        ),
        ...optional(
          'failedFixedItems' in result.run
            ? failedFixedItemsLine(result.run.failedFixedItems, REASON_LENGTH)
            : undefined
        )
      ]
      if (result.topics.length === 0) {
        return [title, AdminBotText.BreakdownNoRecords, ...failed].join('\n')
      }
      const topics = result.topics.map((topic) =>
        [
          AdminBotText.BreakdownTopic(placementKeyOf(topic.searchTopic)),
          countsLine(topic, topic.byGroup),
          ...optional(sourcesLine(topic.bySource))
        ].join('\n')
      )
      const total = [
        AdminBotText.BreakdownTotal,
        countsLine(totalOf(result.topics), sumOf(result.topics.map(({ byGroup }) => byGroup))),
        ...optional(sourcesLine(sumOf(result.topics.map(({ bySource }) => bySource))))
      ].join('\n')
      return [title, ...topics, total, ...failed, AdminBotText.BreakdownHelpHint].join('\n\n')
    }
  }
}

/** The answer to `/breakdown help` (task 6.15): what each count means; the excluding groups are those of the search criteria. */
export function formatBreakdownHelp(excludedGroups: readonly string[]): string {
  return AdminBotText.BreakdownHelp(excludedGroups.map((group) => `«${group}»`).join(', '))
}

/** The counts of a topic or of the run, the excluded ones with how many each group dropped, the fixed items' groups as one. */
function countsLine(counts: BreakdownCounts, byGroup: Readonly<Record<string, number>>): string {
  const named: Record<string, number> = {}
  for (const [group, dropped] of Object.entries(byGroup)) {
    const name = isFixedItemGroup(group) ? AdminBotText.BreakdownFixedGroup : group
    named[name] = (named[name] ?? 0) + dropped
  }
  return AdminBotText.BreakdownCounts(counts, listOf(named))
}

/** Counts by name, `tavily 12, rss 3`; empty for none. */
function listOf(counts: Readonly<Record<string, number>>): string {
  return Object.entries(counts)
    .map(([name, count]) => `${name} ${String(count)}`)
    .join(', ')
}

/** The counts of the sources; undefined for records made before the sources were recorded (task 8.1). */
function sourcesLine(bySource: Readonly<Record<string, number>>): string | undefined {
  const sources = listOf(bySource)
  return sources === '' ? undefined : AdminBotText.BreakdownSources(sources)
}

function sumOf(tallies: readonly Readonly<Record<string, number>>[]): Record<string, number> {
  const total: Record<string, number> = {}
  for (const tally of tallies) {
    for (const [name, count] of Object.entries(tally)) {
      total[name] = (total[name] ?? 0) + count
    }
  }
  return total
}

function optional(line: string | undefined): string[] {
  return line === undefined ? [] : [line]
}

function totalOf(topics: readonly TopicBreakdown[]): BreakdownCounts {
  const sum = (name: keyof BreakdownCounts): number => topics.reduce((total, topic) => total + topic[name], 0)
  return {
    found: sum('found'),
    sameLinks: sum('sameLinks'),
    outOfScope: sum('outOfScope'),
    excluded: sum('excluded'),
    unjudged: sum('unjudged'),
    kept: sum('kept'),
    sameEvents: sum('sameEvents'),
    taken: sum('taken')
  }
}
