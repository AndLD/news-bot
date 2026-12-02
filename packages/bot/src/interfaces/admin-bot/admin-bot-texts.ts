/** Every string the admin bot says (stack §3): Ukrainian, in one module. */
export const AdminBotText = {
  Start: 'Вітаю! Я адмін-бот news-bot. Відповідаю лише учасникам адмін-чату. Команди — у /help.',
  Help: [
    'Доступні команди:',
    '/start — привітання',
    '/help — цей список',
    '/stats — кількість новин і дописів за сьогодні, 7 і 30 днів',
    '/runs — останні запуски пошуку',
    '/channels — дописи кожного каналу',
    '/posts — останні дописи з їхніми кодами',
    '/delete <код> — зняти допис з усіх каналів'
  ].join('\n'),
  Failed: 'Не вдалося отримати дані, спробуйте пізніше.',
  StatsTitle: 'Статистика',
  RunsTitle: 'Останні запуски пошуку:',
  NoRuns: 'Запусків пошуку ще не було.',
  ChannelsTitle: 'Дописи за каналами:',
  NoChannels: 'Жоден допис ще не опубліковано.',
  PostsTitle: 'Останні дописи:',
  NoPosts: 'Дописів ще немає.',
  DeleteUsage: 'Вкажіть код допису: /delete <код>. Коди — у /posts.',
  PostDeleted: (postId: string): string => `Допис ${postId} видалено з усіх каналів.`,
  PostNotFound: (postId: string): string => `Допису з кодом ${postId} немає.`,
  PostAlreadyDeleted: (postId: string): string => `Допис ${postId} уже видалено.`,
  PostNotPublished: (postId: string): string => `Допис ${postId} не було опубліковано, видаляти нічого.`,
  PostDeleteFailed: (postId: string, messages: number): string =>
    `Не вдалося видалити допис ${postId} з усіх каналів: не видалено повідомлень — ${String(messages)}. Спробуйте ще раз.`
} as const

/** The periods of the counts, as the administrator reads them. */
export const PeriodLabel = {
  today: 'Сьогодні',
  last7Days: 'За 7 днів',
  last30Days: 'За 30 днів'
} as const

/** The states of a post and the outcomes of a run, in words. */
export const StateLabel = {
  composed: 'складено',
  published: 'опубліковано',
  rejected: 'відхилено',
  deleted: 'видалено',
  succeeded: 'успішно',
  failed: 'помилка',
  working: 'триває'
} as const
