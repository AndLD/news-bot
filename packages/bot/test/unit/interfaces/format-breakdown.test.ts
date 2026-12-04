import { BreakdownOutcome } from '../../../src/application/search/run-breakdowns'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { startSearchRun } from '../../../src/domain/search-run'
import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatBreakdown } from '../../../src/interfaces/admin-bot/format-breakdown'

const window = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }
const run = startSearchRun('run-1', window, window.to, RunTrigger.Scheduled)

describe('formatBreakdown', () => {
  it('shows the counts of each search topic and the totals of the run', () => {
    const text = formatBreakdown({
      outcome: BreakdownOutcome.Found,
      run,
      topics: [
        {
          searchTopic: { topicId: 'economy' },
          found: 5,
          sameLinks: 1,
          kept: 2,
          excluded: 1,
          outOfScope: 1,
          sameEvents: 1,
          taken: 1
        },
        {
          searchTopic: { topicId: 'local', partId: 'kyiv' },
          found: 3,
          sameLinks: 0,
          kept: 1,
          excluded: 0,
          outOfScope: 2,
          sameEvents: 0,
          taken: 1
        }
      ]
    })

    expect(text).toBe(
      [
        'Розбір запуску run-1 (02.12, 07:00):',
        'Тема «economy»\nЗнайдено: 5, Ті самі посилання: 1, Залишено відбором: 2, Виключено: 1, Поза межами: 1, Ті самі події: 1, Взято: 1',
        'Тема «local/kyiv»\nЗнайдено: 3, Ті самі посилання: 0, Залишено відбором: 1, Виключено: 0, Поза межами: 2, Ті самі події: 0, Взято: 1',
        'Разом\nЗнайдено: 8, Ті самі посилання: 1, Залишено відбором: 3, Виключено: 1, Поза межами: 3, Ті самі події: 1, Взято: 2'
      ].join('\n\n')
    )
  })

  it('says when the run has no records', () => {
    expect(formatBreakdown({ outcome: BreakdownOutcome.Found, run, topics: [] })).toBe(
      `Розбір запуску run-1 (02.12, 07:00):\n${AdminBotText.BreakdownNoRecords}`
    )
  })

  it('says when there is no run, or none of the id', () => {
    expect(formatBreakdown({ outcome: BreakdownOutcome.NoRun })).toBe(AdminBotText.BreakdownNoRun)
    expect(formatBreakdown({ outcome: BreakdownOutcome.NotFound, runId: 'run-9' })).toBe(
      AdminBotText.BreakdownRunNotFound('run-9')
    )
  })
})
