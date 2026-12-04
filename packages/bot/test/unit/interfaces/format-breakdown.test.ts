import { BreakdownOutcome } from '../../../src/application/search/run-breakdowns'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../../src/domain/search-run'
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
          taken: 1,
          bySource: { tavily: 4, rss: 2 }
        },
        {
          searchTopic: { topicId: 'local', partId: 'kyiv' },
          found: 3,
          sameLinks: 0,
          kept: 1,
          excluded: 0,
          outOfScope: 2,
          sameEvents: 0,
          taken: 1,
          bySource: { tavily: 3 }
        }
      ]
    })

    expect(text).toBe(
      [
        'Розбір запуску run-1 (02.12, 07:00):',
        'Тема «economy»\nЗнайдено: 5, Ті самі посилання: 1, Залишено відбором: 2, Виключено: 1, Поза межами: 1, Ті самі події: 1, Взято: 1\nЗнайшли джерела: tavily 4, rss 2',
        'Тема «local/kyiv»\nЗнайдено: 3, Ті самі посилання: 0, Залишено відбором: 1, Виключено: 0, Поза межами: 2, Ті самі події: 0, Взято: 1\nЗнайшли джерела: tavily 3',
        'Разом\nЗнайдено: 8, Ті самі посилання: 1, Залишено відбором: 3, Виключено: 1, Поза межами: 3, Ті самі події: 1, Взято: 2\nЗнайшли джерела: tavily 7, rss 2'
      ].join('\n\n')
    )
  })

  it('leaves out the sources of records made before they were recorded, and names the sources that failed', () => {
    const finished = succeedSearchRun(run, { found: 1, taken: 0 }, window.to, [
      { sourceId: 'rss', reason: 'the feed is down' }
    ])
    const topic = {
      searchTopic: { topicId: 'economy' },
      found: 1,
      sameLinks: 0,
      kept: 0,
      excluded: 0,
      outOfScope: 1,
      sameEvents: 0,
      taken: 0,
      bySource: {}
    }

    expect(formatBreakdown({ outcome: BreakdownOutcome.Found, run: finished, topics: [topic] })).toBe(
      [
        'Розбір запуску run-1 (02.12, 07:00):',
        'Тема «economy»\nЗнайдено: 1, Ті самі посилання: 0, Залишено відбором: 0, Виключено: 0, Поза межами: 1, Ті самі події: 0, Взято: 0',
        'Разом\nЗнайдено: 1, Ті самі посилання: 0, Залишено відбором: 0, Виключено: 0, Поза межами: 1, Ті самі події: 0, Взято: 0',
        'Не відповіли джерела: rss (the feed is down)'
      ].join('\n\n')
    )
    const failed = failSearchRun(run, 'every enabled source failed', { found: 0, taken: 0 }, window.to, [
      { sourceId: 'tavily', reason: 'x'.repeat(150) }
    ])
    expect(formatBreakdown({ outcome: BreakdownOutcome.Found, run: failed, topics: [] })).toBe(
      `Розбір запуску run-1 (02.12, 07:00):\n${AdminBotText.BreakdownNoRecords}\nНе відповіли джерела: tavily (${'x'.repeat(100)})`
    )
  })

  it('names the fixed items the run left out, after the sources that failed (task 8.6)', () => {
    const fixed = { filled: [], failed: [{ itemId: 'nbu-rates', reason: 'y'.repeat(150) }] }
    const finished = succeedSearchRun(
      run,
      { found: 0, taken: 0 },
      window.to,
      [{ sourceId: 'rss', reason: 'down' }],
      fixed
    )
    expect(formatBreakdown({ outcome: BreakdownOutcome.Found, run: finished, topics: [] })).toBe(
      [
        'Розбір запуску run-1 (02.12, 07:00):',
        AdminBotText.BreakdownNoRecords,
        'Не відповіли джерела: rss (down)',
        `Без фіксованих рядків: nbu-rates (${'y'.repeat(100)})`
      ].join('\n')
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
