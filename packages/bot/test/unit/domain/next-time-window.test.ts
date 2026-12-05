import { DomainRuleViolation } from '../../../src/domain/domain-rule-violation'
import { nextTimeWindow } from '../../../src/domain/next-time-window'
import { RunTrigger } from '../../../src/domain/run-trigger'
import type { SucceededSearchRun } from '../../../src/domain/search-run'
import { failSearchRun, startSearchRun, succeedSearchRun } from '../../../src/domain/search-run'
import { createTimeWindow } from '../../../src/domain/time-window'

const LIMIT_HOURS = 24
const at = (iso: string): Date => new Date(iso)

function succeededRun(from: string, to: string): SucceededSearchRun {
  const run = startSearchRun('run', createTimeWindow(at(from), at(to)), at(to), RunTrigger.Scheduled)
  return succeedSearchRun(run, { found: 3, taken: 2 }, at(to))
}

describe('nextTimeWindow', () => {
  it('looks back over the whole limit on the first run', () => {
    expect(nextTimeWindow(undefined, at('2026-12-01T05:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-11-30T05:00:00Z'),
      to: at('2026-12-01T05:00:00Z')
    })
  })

  it('starts a regular run where the last successful run ended', () => {
    const morning = succeededRun('2026-11-30T14:00:00Z', '2026-12-01T05:00:00Z')
    expect(nextTimeWindow(morning, at('2026-12-01T14:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-12-01T05:00:00Z'),
      to: at('2026-12-01T14:00:00Z')
    })
  })

  it('covers a gap shorter than the limit in full', () => {
    const lastBeforeGap = succeededRun('2026-11-30T05:00:00Z', '2026-11-30T14:00:00Z')
    expect(nextTimeWindow(lastBeforeGap, at('2026-12-01T05:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-11-30T14:00:00Z'),
      to: at('2026-12-01T05:00:00Z')
    })
  })

  it('covers a gap exactly as long as the limit in full', () => {
    const lastBeforeGap = succeededRun('2026-11-29T14:00:00Z', '2026-11-30T05:00:00Z')
    expect(nextTimeWindow(lastBeforeGap, at('2026-12-01T05:00:00Z'), LIMIT_HOURS).from).toEqual(
      at('2026-11-30T05:00:00Z')
    )
  })

  it('cuts a gap longer than the limit to the limit', () => {
    const lastBeforeGap = succeededRun('2026-11-27T05:00:00Z', '2026-11-27T14:00:00Z')
    expect(nextTimeWindow(lastBeforeGap, at('2026-12-01T05:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-11-30T05:00:00Z'),
      to: at('2026-12-01T05:00:00Z')
    })
  })

  it('covers the span of a failed run after the last successful one', () => {
    const morning = succeededRun('2026-11-30T14:00:00Z', '2026-12-01T05:00:00Z')
    const afternoon = startSearchRun(
      'run-failed',
      createTimeWindow(at('2026-12-01T05:00:00Z'), at('2026-12-01T14:00:00Z')),
      at('2026-12-01T14:00:00Z'),
      RunTrigger.Manual
    )
    failSearchRun(afternoon, 'Tavily: 503', { found: 0, taken: 0 }, at('2026-12-01T14:01:00Z'))
    expect(nextTimeWindow(morning, at('2026-12-02T05:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-12-01T05:00:00Z'),
      to: at('2026-12-02T05:00:00Z')
    })
  })

  it('uses the configured limit', () => {
    expect(nextTimeWindow(undefined, at('2026-12-01T05:00:00Z'), 6).from).toEqual(at('2026-11-30T23:00:00Z'))
  })

  it('gives an empty window when the last window ends after the start', () => {
    const ahead = succeededRun('2026-12-01T05:00:00Z', '2026-12-01T14:00:00Z')
    expect(nextTimeWindow(ahead, at('2026-12-01T13:00:00Z'), LIMIT_HOURS)).toEqual({
      from: at('2026-12-01T13:00:00Z'),
      to: at('2026-12-01T13:00:00Z')
    })
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('refuses a look-back limit of %s hours', (hours) => {
    expect(() => nextTimeWindow(undefined, at('2026-12-01T05:00:00Z'), hours)).toThrow(DomainRuleViolation)
  })
})
