import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { RunOutcome } from '../../../src/domain/run-outcome'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../../src/domain/search-run'
import { aFilledFixedItem } from '../../support/builders/fixed-item'
import { createTimeWindow } from '../../../src/domain/time-window'

const startedAt = new Date('2026-12-01T05:00:00Z')
const finishedAt = new Date('2026-12-01T05:03:00Z')
const window = createTimeWindow(new Date('2026-11-30T14:00:00Z'), startedAt)

describe('startSearchRun', () => {
  it('starts a run with no outcome', () => {
    const run = startSearchRun('run-1', window, startedAt, RunTrigger.Scheduled)
    expect(run).toEqual({ id: 'run-1', startedAt, timeWindow: window, trigger: RunTrigger.Scheduled })
    expect(run.outcome).toBeUndefined()
  })

  it('refuses a run with no id', () => {
    expect(() => startSearchRun('', window, startedAt, RunTrigger.Scheduled)).toThrow('a search run needs an id')
  })

  it('refuses a window that ends after the start', () => {
    expect(() => startSearchRun('run-1', window, new Date('2026-12-01T04:00:00Z'), RunTrigger.Scheduled)).toThrow(
      'the search run run-1 looks at news after its own start'
    )
  })
})

describe('finishing a run', () => {
  const run = startSearchRun('run-1', window, startedAt, RunTrigger.Scheduled)
  const counts = { found: 12, taken: 9 }

  it('records a success with its counts', () => {
    expect(succeedSearchRun(run, counts, finishedAt)).toEqual({
      ...run,
      outcome: RunOutcome.Succeeded,
      finishedAt,
      counts
    })
  })

  it('records a failure with its error', () => {
    expect(failSearchRun(run, 'Tavily: 429', { found: 0, taken: 0 }, finishedAt)).toMatchObject({
      outcome: RunOutcome.Failed,
      error: 'Tavily: 429',
      timeWindow: window
    })
  })

  it('records the fixed items a run filled and left out, and neither list when it is empty (task 8.6)', () => {
    const filled = { ...aFilledFixedItem() }
    expect(succeedSearchRun(run, counts, finishedAt, [], { filled: [filled], failed: [] })).toEqual({
      ...run,
      outcome: RunOutcome.Succeeded,
      finishedAt,
      counts,
      fixedItems: [filled]
    })
    expect(
      failSearchRun(run, 'late', counts, finishedAt, [], { filled: [], failed: [{ itemId: 'nbu-rates', reason: 'r' }] })
    ).toMatchObject({ failedFixedItems: [{ itemId: 'nbu-rates', reason: 'r' }] })
  })

  it('refuses a failure with no error', () => {
    expect(() => failSearchRun(run, '', counts, finishedAt)).toThrow('needs an error')
  })

  it('refuses to finish a run twice', () => {
    const succeeded = succeedSearchRun(run, counts, finishedAt)
    expect(() => failSearchRun(succeeded, 'late', counts, finishedAt)).toThrow(
      'the search run run-1 has already succeeded'
    )
  })

  it('refuses an end before the start', () => {
    expect(() => succeedSearchRun(run, counts, new Date('2026-12-01T04:59:00Z'))).toThrow(DomainRuleViolation)
  })

  it.each([
    { found: -1, taken: 0 },
    { found: 1.5, taken: 0 },
    { found: 2, taken: -1 },
    { found: 2, taken: 3 }
  ])('refuses the counts %o', (bad) => {
    expect(() => succeedSearchRun(run, bad, finishedAt)).toThrow(DomainRuleViolation)
  })
})
