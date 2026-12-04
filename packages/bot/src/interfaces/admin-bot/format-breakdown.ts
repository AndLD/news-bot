import { BreakdownOutcome, type BreakdownResult } from '../../application/search/run-breakdowns'
import type { TopicBreakdown } from '../../domain/run-breakdown'
import { placementKeyOf } from '../../domain/topic-placement'
import { AdminBotText } from './admin-bot-texts'
import { formatMoment } from './format-statistics'

type Counts = Omit<TopicBreakdown, 'searchTopic'>

/** The answer to `/breakdown`: for each topic of the search, what became of its candidates, then the totals of the run. */
export function formatBreakdown(result: BreakdownResult): string {
  switch (result.outcome) {
    case BreakdownOutcome.NoRun:
      return AdminBotText.BreakdownNoRun
    case BreakdownOutcome.NotFound:
      return AdminBotText.BreakdownRunNotFound(result.runId)
    case BreakdownOutcome.Found: {
      const title = AdminBotText.BreakdownTitle(result.run.id, formatMoment(result.run.startedAt))
      if (result.topics.length === 0) {
        return [title, AdminBotText.BreakdownNoRecords].join('\n')
      }
      const topics = result.topics.map(
        (topic) =>
          `${AdminBotText.BreakdownTopic(placementKeyOf(topic.searchTopic))}\n${AdminBotText.BreakdownCounts(topic)}`
      )
      const total = `${AdminBotText.BreakdownTotal}\n${AdminBotText.BreakdownCounts(totalOf(result.topics))}`
      return [title, ...topics, total].join('\n\n')
    }
  }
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
