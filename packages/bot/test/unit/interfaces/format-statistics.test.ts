import { Network } from '../../../src/domain/network'
import { PostState } from '../../../src/domain/post-state'
import { RunOutcome } from '../../../src/domain/run-outcome'
import type { PeriodCounts, RunSummary } from '../../../src/domain/statistics'
import {
  formatChannels,
  formatCounts,
  formatMoment,
  formatPosts,
  formatRuns
} from '../../../src/interfaces/admin-bot/format-statistics'

const counts = (found: number): PeriodCounts => ({
  found,
  listed: 8,
  skipped: 2,
  published: 1,
  rejected: 3,
  deleted: 4
})
const window = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }

describe('formatMoment', () => {
  it('writes day, month and time in Kyiv time, in winter and in summer', () => {
    expect(formatMoment(new Date('2026-12-02T05:00:00Z'))).toBe('02.12, 07:00')
    expect(formatMoment(new Date('2026-07-09T21:30:00Z'))).toBe('10.07, 00:30')
  })
})

describe('formatCounts', () => {
  it('shows every count of today, the last 7 days and the last 30 days', () => {
    const text = formatCounts({ today: counts(1), last7Days: counts(7), last30Days: counts(30) })
    expect(text).toBe(
      [
        'Статистика',
        'Сьогодні\nЗнайдено новин: 1\nУ дописах: 8\nПропущено: 2\nДописів опубліковано: 1\nВідхилено: 3\nВидалено: 4',
        'За 7 днів\nЗнайдено новин: 7\nУ дописах: 8\nПропущено: 2\nДописів опубліковано: 1\nВідхилено: 3\nВидалено: 4',
        'За 30 днів\nЗнайдено новин: 30\nУ дописах: 8\nПропущено: 2\nДописів опубліковано: 1\nВідхилено: 3\nВидалено: 4'
      ].join('\n\n')
    )
  })
})

describe('formatRuns', () => {
  const run = (changes: Partial<RunSummary>): RunSummary => ({
    id: 'r',
    startedAt: new Date('2026-12-02T05:00:00Z'),
    timeWindow: window,
    manual: false,
    outcome: RunOutcome.Succeeded,
    found: 12,
    taken: 8,
    ...changes
  })

  it('shows when each run started, its window, counts, post and error', () => {
    const text = formatRuns([
      run({ postId: 'ABC234' }),
      run({ outcome: RunOutcome.Failed, found: 0, taken: 0, error: 'x'.repeat(300) }),
      run({ outcome: undefined, found: 0, taken: 0 })
    ])
    expect(text).toBe(
      [
        'Останні запуски пошуку:',
        '1. 02.12, 07:00 — успішно\nКод: r\nВікно: 01.12, 07:00 – 02.12, 07:00\nЗнайдено: 12, взято: 8\nДопис: ABC234',
        `2. 02.12, 07:00 — помилка\nКод: r\nВікно: 01.12, 07:00 – 02.12, 07:00\nЗнайдено: 0, взято: 0\nПомилка: ${'x'.repeat(200)}`,
        '3. 02.12, 07:00 — триває\nКод: r\nВікно: 01.12, 07:00 – 02.12, 07:00\nЗнайдено: 0, взято: 0'
      ].join('\n\n')
    )
  })

  it('marks a run an administrator started as manual', () => {
    expect(formatRuns([run({ manual: true })]).split('\n')[2]).toBe('1. 02.12, 07:00 — успішно (вручну)')
  })

  it('says so when there is no run', () => {
    expect(formatRuns([])).toBe('Запусків пошуку ще не було.')
  })
})

describe('formatChannels', () => {
  it('shows the posts published to, deleted from and missed by each channel', () => {
    const channel = { network: Network.Telegram, address: '@news' }
    expect(formatChannels([{ channel, published: 5, deleted: 2, missed: 1 }])).toBe(
      'Дописи за каналами:\n@news — опубліковано: 5, видалено: 2, пропущено: 1'
    )
  })

  it('says so when no channel has a post', () => {
    expect(formatChannels([])).toBe('Жоден допис ще не опубліковано.')
  })
})

describe('formatPosts', () => {
  it('shows the post id, time, number of news items and state of each post', () => {
    const text = formatPosts([
      { id: 'ABC234', composedAt: new Date('2026-12-02T05:01:00Z'), itemCount: 8, state: PostState.Published },
      { id: 'XYZ789', composedAt: new Date('2026-12-01T05:01:00Z'), itemCount: 5, state: PostState.Deleted }
    ])
    expect(text).toBe(
      'Останні дописи:\nABC234 — 02.12, 07:01 — новин: 8 — опубліковано\nXYZ789 — 01.12, 07:01 — новин: 5 — видалено'
    )
  })

  it('says so when there is no post', () => {
    expect(formatPosts([])).toBe('Дописів ще немає.')
  })
})
