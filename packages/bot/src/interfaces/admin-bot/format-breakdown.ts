import { BreakdownOutcome, type BreakdownResult } from '../../application/search/run-breakdowns'
import type { TopicBreakdown } from '../../domain/run-breakdown'
import { placementKeyOf } from '../../domain/topic-placement'
import { AdminBotText } from './admin-bot-texts'
import { failedFixedItemsLine } from './format-fixed-items'
import { failedSourcesLine } from './format-sources'
import { formatMoment } from './format-statistics'

type Counts = Omit<TopicBreakdown, 'searchTopic' | 'bySource'>

/** The most characters of the reason a source failed that the answer shows. */
const REASON_LENGTH = 100

/**
 * The answer to `/breakdown`: for each topic of the search, what became of its candidates and how many each source found, then the totals of
 * the run, the sources that failed in it and the fixed items it left out (task 8.6).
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
          AdminBotText.BreakdownCounts(topic),
          ...optional(sourcesLine(topic.bySource))
        ].join('\n')
      )
      const total = [
        AdminBotText.BreakdownTotal,
        AdminBotText.BreakdownCounts(totalOf(result.topics)),
        ...optional(sourcesLine(sourcesTotalOf(result.topics)))
      ].join('\n')
      return [title, ...topics, total, ...failed].join('\n\n')
    }
  }
}

/** The counts of the sources, `tavily 12, rss 3`; undefined for records made before the sources were recorded (task 8.1). */
function sourcesLine(bySource: Readonly<Record<string, number>>): string | undefined {
  const entries = Object.entries(bySource)
  if (entries.length === 0) {
    return undefined
  }
  return AdminBotText.BreakdownSources(entries.map(([sourceId, found]) => `${sourceId} ${String(found)}`).join(', '))
}

function sourcesTotalOf(topics: readonly TopicBreakdown[]): Record<string, number> {
  const total: Record<string, number> = {}
  for (const topic of topics) {
    for (const [sourceId, found] of Object.entries(topic.bySource)) {
      total[sourceId] = (total[sourceId] ?? 0) + found
    }
  }
  return total
}

function optional(line: string | undefined): string[] {
  return line === undefined ? [] : [line]
}

function totalOf(topics: readonly TopicBreakdown[]): Counts {
  const sum = (name: keyof Counts): number => topics.reduce((total, topic) => total + topic[name], 0)
  return {
    found: sum('found'),
    sameLinks: sum('sameLinks'),
    kept: sum('kept'),
    excluded: sum('excluded'),
    outOfScope: sum('outOfScope'),
    sameEvents: sum('sameEvents'),
    taken: sum('taken')
  }
}
