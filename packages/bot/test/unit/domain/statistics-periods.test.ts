import { StatisticsPeriod } from '../../../src/domain/statistics'
import { periodStarts, startOfDay } from '../../../src/domain/statistics-periods'

const at = (iso: string): Date => new Date(iso)

describe('startOfDay', () => {
  it.each([
    ['winter, Kyiv is UTC+2', '2026-12-03T10:00:00Z', '2026-12-02T22:00:00.000Z'],
    ['summer, Kyiv is UTC+3', '2026-07-10T10:00:00Z', '2026-07-09T21:00:00.000Z'],
    ['just after Kyiv midnight', '2026-12-02T22:00:00Z', '2026-12-02T22:00:00.000Z'],
    ['just before Kyiv midnight', '2026-12-02T21:59:59Z', '2026-12-01T22:00:00.000Z'],
    ['the day the clock goes forward (2026-03-29)', '2026-03-29T12:00:00Z', '2026-03-28T22:00:00.000Z'],
    ['the day after it', '2026-03-30T00:30:00Z', '2026-03-29T21:00:00.000Z'],
    ['the day the clock goes back (2026-10-25)', '2026-10-25T12:00:00Z', '2026-10-24T21:00:00.000Z'],
    ['the day after it', '2026-10-26T00:30:00Z', '2026-10-25T22:00:00.000Z']
  ])('%s', (_name, now, expected) => {
    expect(startOfDay(at(now)).toISOString()).toBe(expected)
  })

  it('reads another zone when it is given one', () => {
    expect(startOfDay(at('2026-12-03T10:00:00Z'), 'UTC').toISOString()).toBe('2026-12-03T00:00:00.000Z')
  })
})

describe('periodStarts', () => {
  it('starts today at Kyiv midnight and the other periods 7 and 30 days back from now', () => {
    const starts = periodStarts(at('2026-12-03T10:00:00Z'))
    expect(starts[StatisticsPeriod.Today].toISOString()).toBe('2026-12-02T22:00:00.000Z')
    expect(starts[StatisticsPeriod.Last7Days].toISOString()).toBe('2026-11-26T10:00:00.000Z')
    expect(starts[StatisticsPeriod.Last30Days].toISOString()).toBe('2026-11-03T10:00:00.000Z')
  })
})
