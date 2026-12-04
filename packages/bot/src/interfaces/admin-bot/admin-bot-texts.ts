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
    '/delete <код> — зняти допис з усіх каналів',
    '/pause — призупинити пошук за розкладом',
    '/resume — відновити пошук за розкладом',
    '/run — запустити пошук і допис зараз',
    '/schedule — час пошуку за розкладом',
    '/schedule 07:00,16:00 — змінити час пошуку (київський час)',
    '/schedule reset — повернути час із файлу середовища'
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
    `Не вдалося видалити допис ${postId} з усіх каналів: не видалено повідомлень — ${String(messages)}. Спробуйте ще раз.`,
  Paused:
    'Пошук за розкладом призупинено. Запуск, що вже триває, завершиться. Відновити — /resume, запустити зараз — /run.',
  AlreadyPaused: 'Пошук за розкладом уже призупинено. Відновити — /resume.',
  Resumed: 'Пошук за розкладом відновлено.',
  AlreadyRunning: 'Пошук за розкладом уже працює.',
  RunStarted: 'Пошук запущено. Напишу, коли він завершиться.',
  RunAlreadyWorking: 'Пошук уже триває, новий не запущено. Спробуйте, коли він завершиться.',
  RunNotRecorded: 'Пошук не вдалося завершити: сховище недоступне. Подробиці — у журналі.',
  RunFinished: (found: number, taken: number): string =>
    `Пошук завершено. Знайдено новин: ${String(found)}, взято: ${String(taken)}.`,
  RunFailed: (error: string): string => `Пошук не вдався, допис не опубліковано: ${error}`,
  RunNoNews: 'Нових новин немає, тож допис не опубліковано.',
  RunPublished: (postId: string, listed: number): string =>
    `Опубліковано допис ${postId}, новин у ньому: ${String(listed)}.`,
  RunRejected: (postId: string, reason: string): string =>
    `Допис ${postId} не опубліковано: його відхилила перевірка мови. ${reason}`,
  RunNotDelivered: (postId: string): string =>
    `Допис ${postId} не опубліковано: жоден канал його не прийняв. Подробиці — у журналі.`,
  ScheduleTimes: (times: string): string => `Час пошуку за розкладом (київський час): ${times}.`,
  ScheduleFromAdminBot: 'Час задано в адмін-боті.',
  ScheduleFromEnvironment: 'Час — із файлу середовища (SEARCH_SCHEDULE).',
  ScheduleRunning: 'Пошук за розкладом працює.',
  SchedulePaused: 'Пошук за розкладом призупинено. Відновити — /resume.',
  ScheduleUsage: 'Змінити — /schedule 07:00,16:00, повернути з файлу середовища — /schedule reset.',
  ScheduleSet: (times: string): string =>
    `Новий час пошуку (київський час): ${times}. Діє одразу; запуск, що вже триває, завершиться.`,
  ScheduleNoTimes: 'Час не змінено: не вказано жодного часу. Приклад: /schedule 07:00,16:00.',
  ScheduleWrongTime: (wrong: string): string =>
    `Час не змінено: «${wrong}» — не час доби у форматі ГГ:ХХ. Приклад: /schedule 07:00,16:00.`,
  ScheduleReset: (times: string): string => `Час пошуку знову з файлу середовища: ${times}.`,
  ScheduleAlreadyFromEnvironment: (times: string): string => `Час пошуку й так із файлу середовища: ${times}.`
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
  working: 'триває',
  manual: 'вручну'
} as const
