import { ClearOutcome, type ClearResult, type RunToClear } from '../../../src/application/clearing/clear-run'
import { Network } from '../../../src/domain/network'
import { PostState } from '../../../src/domain/post-state'
import { RunTrigger } from '../../../src/domain/run-trigger'
import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatClearResult } from '../../../src/interfaces/admin-bot/format-clear-result'
import { aFailedRun, aSucceededRun } from '../../support/builders/run-result'

const channel = (address: string): { network: typeof Network.Telegram; address: string } => ({
  network: Network.Telegram,
  address
})
const at = new Date('2026-12-03T05:02:00Z')
const fields = { id: 'POST01', runId: 'run-1', listedItemIds: ['n1'], skippedItemIds: [], composedAt: at }
const run: RunToClear = {
  runId: 'run-1',
  run: aSucceededRun(5, 2, RunTrigger.Scheduled),
  isNewest: true,
  posts: [
    {
      ...fields,
      state: PostState.Published,
      publishedAt: at,
      messages: [{ channel: channel('@one'), messageIds: ['1'] }],
      missed: [
        { channel: channel('@two'), reason: 'r', messageIds: ['2'] },
        { channel: channel('@three'), reason: 'r', messageIds: [] }
      ]
    }
  ],
  newsItems: 2,
  candidates: 5,
  outlets: { removed: ['a.ua', 'b.ua'], staying: ['c.ua'], counted: [] }
}
const shown = (changes: Partial<RunToClear> = {}): string =>
  formatClearResult({ outcome: ClearOutcome.Shown, shown: { ...run, ...changes } })
const cleared = (changes: Partial<Extract<ClearResult, { outcome: 'cleared' }>> = {}): string =>
  formatClearResult({
    outcome: ClearOutcome.Cleared,
    runId: 'run-1',
    wasNewest: true,
    messages: 3,
    erased: { posts: 1, newsItems: 2, candidates: 5, outlets: run.outlets },
    left: [],
    ...changes
  })

describe('the answers of /clear (task 6.17)', () => {
  it('show the time and outcome of the run, its post and channels, its counts and outlets, and how to confirm', () => {
    expect(shown()).toBe(
      [
        'Запуск run-1',
        'Час: 03.12, 07:00 — успішно',
        'Допис: POST01 — опубліковано; канали: @one, @two',
        'Кандидатів: 5, новин: 2',
        'Видання, які він додав і які буде видалено: a.ua, b.ua',
        'Видання, які він додав і які залишаться (їх змінив адміністратор, або їх додали б і без цього запуску): c.ua',
        '',
        'Поки нічого не змінено. Видалити все це назавжди, разом із дописом у каналах, — протягом 10 хвилин: /clear run-1 confirm'
      ].join('\n')
    )
  })

  it('warn of what stays after a run that is not the newest', () => {
    const text = shown({ isNewest: false })
    expect(text).toContain('могли відкинути новини як повтори новин цього запуску, і ці новини не повернуться')
    expect(text).toContain('наступний запуск може знову взяти ту саму подію')
    expect(text).toContain('наступний пошук почнеться від останнього успішного запуску')
  })

  it('show a failed manual run with no post, and that an older run did not record its outlets', () => {
    const text = shown({
      run: aFailedRun('Tavily: 503'),
      posts: [],
      outlets: { removed: [], staying: [], counted: [] }
    })
    expect(text).toContain('Час: 03.12, 07:00 — помилка (вручну)\nДопису немає.')
    expect(text).toContain(AdminBotText.ClearNoOutlets)
  })

  it('show a post that is in no channel, and data whose run is not stored', () => {
    const text = formatClearResult({
      outcome: ClearOutcome.Shown,
      shown: {
        runId: 'run-1',
        isNewest: false,
        posts: [{ ...fields, state: PostState.Composed }],
        newsItems: 2,
        candidates: 5,
        outlets: run.outlets
      }
    })
    expect(text).toContain(`${AdminBotText.ClearRunNotStored}\nДопис: POST01 — не доставлено\n`)
  })

  it('name a run that has not ended', () => {
    const { startedAt, timeWindow, trigger } = aSucceededRun(0, 0, RunTrigger.Scheduled)
    expect(shown({ run: { id: 'run-1', startedAt, timeWindow, trigger } })).toContain('— триває')
  })

  it('tell what was deleted, that nothing is left, and what the next run does', () => {
    expect(cleared()).toBe(
      [
        'Запуск run-1 очищено.',
        'Видалено: повідомлень у каналах — 3, дописів — 1, новин — 2, кандидатів — 5, видань — 2.',
        'Видалені видання: a.ua, b.ua',
        'Видання, які він додав і які залишилися: c.ua',
        'Перевірка: у базі не лишилося нічого з кодом цього запуску.',
        AdminBotText.ClearedNewest
      ].join('\n')
    )
  })

  it('tell of an older run with no outlets recorded', () => {
    const erased = { posts: 0, newsItems: 0, candidates: 0, outlets: { removed: [], staying: [], counted: [] } }
    const text = cleared({ wasNewest: false, erased })
    expect(text).toContain(AdminBotText.ClearNoOutlets)
    expect(text).not.toContain(AdminBotText.ClearedNewest)
  })

  it('tell what is left, or that it could not be checked', () => {
    expect(
      cleared({
        left: [
          { collection: 'posts', documents: 1 },
          { collection: 'outlets', documents: 2 }
        ]
      })
    ).toContain('у базі ще є дані з кодом цього запуску: posts — 1, outlets — 2.')
    expect(cleared({ left: undefined })).toContain(AdminBotText.ClearNotChecked('run-1'))
  })

  it('say that a message is left, where, and how to try again', () => {
    const failure = (
      address: string,
      messageId: string
    ): { channel: ReturnType<typeof channel>; messageId: string; reason: string } => ({
      channel: channel(address),
      messageId,
      reason: 'r'
    })
    const text = formatClearResult({
      outcome: ClearOutcome.MessagesLeft,
      runId: 'run-1',
      failures: [failure('@one', '1'), failure('@one', '2'), failure('@two', '3')]
    })
    expect(text).toContain('базу не змінено: не вдалося видалити повідомлень — 3 (@one, @two)')
    expect(text).toContain('/clear run-1 confirm')
  })

  it('say that nothing has the code', () => {
    expect(formatClearResult({ outcome: ClearOutcome.NotFound, runId: 'x' })).toBe(AdminBotText.ClearNotFound('x'))
  })
})
