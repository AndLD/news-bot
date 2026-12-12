/** Every string the admin bot says (stack §3): Ukrainian, in one module. */
export const AdminBotText = {
  Start: 'Вітаю! Я адмін-бот news-bot. Відповідаю лише учасникам адмін-чату. Команди — у /help.',
  Help: [
    'Доступні команди:',
    '/start — привітання',
    '/help — цей список',
    '/stats — кількість новин і дописів за сьогодні, 7 і 30 днів',
    '/runs — останні запуски пошуку з їхніми кодами',
    '/breakdown — що сталося з кандидатами останнього запуску, за темами',
    '/breakdown <код> — те саме для запуску з цим кодом',
    '/breakdown help — що означає кожне число в /breakdown',
    '/clear <код> — показати, що лишив по собі запуск із цим кодом',
    '/clear <код> confirm — видалити цей запуск і все, що він лишив',
    '/channels — дописи кожного каналу',
    '/posts — останні дописи з їхніми кодами',
    '/delete <код> — зняти допис з усіх каналів',
    '/resend <код> — надіслати ще раз допис, що не дійшов до жодного каналу, або решту допису, що дійшов не повністю',
    '/pause — призупинити пошук за розкладом',
    '/resume — відновити пошук за розкладом',
    '/run — запустити пошук і допис зараз',
    '/schedule — час пошуку за розкладом',
    '/schedule 07:00,16:00 — змінити час пошуку (київський час)',
    '/schedule reset — повернути час із файлу середовища',
    '/sources — джерела пошуку та їхній стан',
    '/source off <код> — вимкнути джерело',
    '/source on <код> — увімкнути джерело',
    '/source reset <код> — повернути стан джерела з файлу джерел',
    '/outlets — видання, знайдені запусками',
    '/outlet off <домен> — не використовувати видання',
    '/outlet on <домен> — знову використовувати видання',
    '/feeds — стрічки RSS і видання без них',
    '/feeds find — пошукати стрічки зараз',
    '/feeds add <адреса> — додати стрічку',
    '/feeds remove <домен> — прибрати стрічку видання'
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
  DeleteBusy: 'Зараз очищується запуск, допис не видалено. Спробуйте, коли це завершиться.',
  ClearUsage:
    'Вкажіть код запуску: /clear <код>. Коди — у /runs. Ця команда лише покаже, що лишив запуск; видалити — /clear <код> confirm.',
  ClearBusy: 'Зараз триває пошук, надсилання або видалення дописів, запуск не очищено. Спробуйте, коли це завершиться.',
  ClearNotFound: (runId: string): string =>
    `Запуску з кодом ${runId} немає, і в базі нічого з цим кодом не лишилося. Коди — у /runs.`,
  ClearFailed: (runId: string): string =>
    `Запуск ${runId} не вдалося очистити, подробиці — у журналі. Дописи могли вже зникнути з каналів; дані в базі видаляються лише всі разом. Перевірити і спробувати ще раз — /clear ${runId}.`,
  ClearMessagesLeft: (runId: string, messages: number, channels: string): string =>
    `Запуск ${runId} не очищено, базу не змінено: не вдалося видалити повідомлень — ${String(messages)} (${channels}). Решту повідомлень допису вже видалено. Подробиці — у журналі. Спробувати ще раз — /clear ${runId} confirm.`,
  ClearTitle: (runId: string): string => `Запуск ${runId}`,
  ClearRunTime: (moment: string, state: string): string => `Час: ${moment} — ${state}`,
  ClearRunNotStored: 'Самого запуску в базі немає, лишилися тільки дані з його кодом.',
  ClearNoPost: 'Допису немає.',
  ClearPost: (postId: string, state: string): string => `Допис: ${postId} — ${state}`,
  ClearPostOnChannels: (postId: string, state: string, channels: string): string =>
    `Допис: ${postId} — ${state}; канали: ${channels}`,
  ClearCounts: (candidates: number, newsItems: number): string =>
    `Кандидатів: ${String(candidates)}, новин: ${String(newsItems)}`,
  ClearOutletsGo: (domains: string): string => `Видання, які він додав і які буде видалено: ${domains}`,
  ClearOutletsStay: (domains: string): string =>
    `Видання, які він додав і які залишаться (їх змінив адміністратор, або їх додали б і без цього запуску): ${domains}`,
  ClearNoOutlets:
    'Видань, доданих цим запуском, не записано, тож жодне не видаляється. Запуски, зроблені до появи команди /clear, не записували, які видання додали.',
  ClearNotNewest: [
    'Це не останній запуск, тож буде видалено лише його власні дані, а наслідки в пізніших запусках залишаться:',
    '— пізніші запуски могли відкинути новини як повтори новин цього запуску, і ці новини не повернуться;',
    '— наступний запуск може знову взяти ту саму подію;',
    '— наступний пошук почнеться від останнього успішного запуску, а не від часу цього.'
  ].join('\n'),
  ClearConfirm: (runId: string): string =>
    `Поки нічого не змінено. Видалити все це назавжди, разом із дописом у каналах, — протягом 10 хвилин: /clear ${runId} confirm`,
  Cleared: (runId: string): string => `Запуск ${runId} очищено.`,
  ClearedCounts: (counts: {
    messages: number
    posts: number
    newsItems: number
    candidates: number
    outlets: number
  }): string =>
    `Видалено: повідомлень у каналах — ${String(counts.messages)}, дописів — ${String(counts.posts)}, новин — ${String(counts.newsItems)}, кандидатів — ${String(counts.candidates)}, видань — ${String(counts.outlets)}.`,
  ClearedOutlets: (domains: string): string => `Видалені видання: ${domains}`,
  ClearedOutletsStay: (domains: string): string => `Видання, які він додав і які залишилися: ${domains}`,
  ClearNothingLeft: 'Перевірка: у базі не лишилося нічого з кодом цього запуску.',
  ClearLeft: (runId: string, places: string): string =>
    `Перевірка: у базі ще є дані з кодом цього запуску: ${places}. Видалити їх — /clear ${runId}.`,
  ClearNotChecked: (runId: string): string =>
    `Перевірити базу після видалення не вдалося. Чи щось лишилося, покаже /clear ${runId}.`,
  ClearedNewest:
    'Наступний запуск знову шукатиме за той самий час (у межах LOOK_BACK_HOURS) і може взяти ті самі новини.',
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
    `Допис ${postId} не опубліковано: жоден канал його не прийняв. Подробиці — у журналі. Надіслати ще раз — /resend ${postId}.`,
  ScheduledRunFailed: (when: string, reason: string, inARow: number): string =>
    `Пошук за розкладом (${when}) не вдався, допис не опубліковано: ${reason}\nНевдалих запусків за розкладом поспіль: ${String(inARow)}.`,
  ScheduledRunsRecovered: (when: string, failed: number): string =>
    `Пошук за розкладом знову працює: запуск ${when} вдався. Невдалих запусків поспіль перед ним: ${String(failed)}.`,
  ScheduledRunPost: (when: string, line: string): string => `Пошук за розкладом (${when}).\n${line}`,
  ScheduledRunInterrupted: (when: string, reason: string): string =>
    `Пошук за розкладом не вдалося завершити (${when}), допис міг не бути опублікований: ${reason}\nПодробиці — у журналі.`,
  ResendUsage: 'Вкажіть код допису: /resend <код>. Коди — у /posts.',
  ResendBusy: 'Зараз триває пошук або інше надсилання, допис не надіслано. Спробуйте, коли воно завершиться.',
  ResendFailed: (postId: string): string => `Допис ${postId} не вдалося надіслати ще раз. Подробиці — у журналі.`,
  ResendPublished: (postId: string, listed: number): string =>
    `Допис ${postId} надіслано ще раз і опубліковано, новин у ньому: ${String(listed)}.`,
  ResendNotDelivered: (postId: string): string =>
    `Допис ${postId} знову не опубліковано: жоден канал його не прийняв. Подробиці — у журналі. Спробувати ще раз — /resend ${postId}.`,
  ResendNotComposed: (postId: string, state: string): string =>
    `Допис ${postId} не надіслано: його стан — «${state}». Надіслати ще раз можна лише допис, що не дійшов до жодного каналу, або решту допису, що дійшов не повністю.`,
  PartlyDelivered: (postId: string, channels: string): string =>
    `Допис ${postId} дійшов не повністю:\n${channels}\nНадіслати решту — /resend ${postId}.`,
  PartlyDeliveredChannel: (address: string, sent: number, total: number | undefined, reason: string): string =>
    total === undefined
      ? `${address}: надіслано повідомлень: ${String(sent)} (${reason})`
      : `${address}: надіслано ${String(sent)} з ${String(total)} повідомлень (${reason})`,
  PartlyDeliveredUncertain: 'Останнє повідомлення могло дійти: перевірте канал перед /resend.',
  ResendRestSent: (postId: string): string => `Решту допису ${postId} надіслано: тепер він повний у кожному каналі.`,
  BreakdownNoRun: 'Запусків пошуку ще не було.',
  BreakdownRunNotFound: (runId: string): string => `Запуску з кодом ${runId} немає. Коди — у /runs.`,
  BreakdownTitle: (runId: string, startedAt: string): string => `Розбір запуску ${runId} (${startedAt}):`,
  BreakdownNoRecords:
    'Кандидатів цього запуску не записано: запис вимкнено (RECORD_CANDIDATES), записи видалено або пошук нічого не знайшов.',
  BreakdownTopic: (topic: string): string => `Тема «${topic}»`,
  BreakdownSources: (counts: string): string => `Знайшли джерела: ${counts}`,
  FailedSources: (failures: string): string => `Не відповіли джерела: ${failures}`,
  FailedFixedItems: (failures: string): string => `Без фіксованих рядків: ${failures}`,
  GeneratedTextFailed: (reason: string): string => `Унизу допису запасні слова замість написаних моделлю: ${reason}`,
  BreakdownTotal: 'Разом',
  BreakdownCounts: (
    counts: {
      found: number
      sameLinks: number
      outOfScope: number
      excluded: number
      unjudged: number
      kept: number
      sameEvents: number
      taken: number
    },
    excludedGroups: string
  ): string =>
    [
      `Знайдено: ${String(counts.found)}`,
      `Повторні посилання: ${String(counts.sameLinks)}`,
      `Не за темами: ${String(counts.outOfScope)}`,
      `Виключені теми: ${String(counts.excluded)}${excludedGroups === '' ? '' : ` (${excludedGroups})`}`,
      ...(counts.unjudged === 0 ? [] : [`Без оцінки: ${String(counts.unjudged)}`]),
      `Пройшли відбір: ${String(counts.kept)}`,
      `Повтори подій: ${String(counts.sameEvents)}`,
      `Взято: ${String(counts.taken)}`
    ].join(', '),
  BreakdownFixedGroup: 'вже у фіксованих рядках',
  BreakdownHelpHint: 'Що означають ці числа — /breakdown help',
  BreakdownHelp: (excludedGroups: string): string =>
    [
      'Що означають числа в /breakdown, у порядку, в якому запуск відсіює новини.',
      'Знайдено — усе, що дали джерела на запити пошуку. Наприклад, одна стаття від Tavily і три зі стрічок RSS — це 4.',
      'Повторні посилання — новина з таким самим посиланням уже є в цьому запуску або в базі, тож удруге її не оцінюють. Наприклад, стаття, яку знайшли за двома запитами.',
      'Не за темами — мовна модель вирішила, що новина не про Україну або не про жодну з тем дайджесту. Наприклад, вибори в іншій країні, не пов’язані з Україною.',
      `Виключені теми — про те, що не публікується, навіть коли тема підходить: ${excludedGroups}. Наприклад, повідомлення про повітряну тривогу. Сюди ж — те, що допис уже показує фіксованим рядком (як-от курс долара). У дужках — скільки відсіяла кожна група.`,
      'Без оцінки — мовна модель не дала про ці новини придатної відповіді, тож у цьому запуску їх не взято. Зазвичай таких немає, і тоді це число не показано.',
      'Пройшли відбір — новини за темами і не з виключених. Це ще не все для допису: звідси ще прибирають повтори подій.',
      'Повтори подій — про ту саму подію вже розповідає інша новина, з цього запуску або збережена раніше. Наприклад, два видання про одне рішення НБУ.',
      'Взято — новини, які запуск зберіг; з них складається допис.',
      'Знайшли джерела — скільки новин дало кожне джерело (rss:<домен> — стрічка одного видання). Новину від двох джерел пораховано в обох, тож разом може бути більше, ніж «Знайдено».',
      [
        'Як це сходиться в запуску, що вдався:',
        'Знайдено = Повторні посилання + Не за темами + Виключені теми + Без оцінки + Пройшли відбір',
        'Пройшли відбір = Повтори подій + Взято',
        'Якщо запуск не вдався, частину новин не оцінено, і суми не зійдуться.'
      ].join('\n'),
      'Тема над числами — та, за запитом якої новину знайшли, а не та, до якої її віднесли.'
    ].join('\n\n'),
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
  ScheduleAlreadyFromEnvironment: (times: string): string => `Час пошуку й так із файлу середовища: ${times}.`,
  SourcesTitle: 'Джерела пошуку:',
  NoSources: 'У файлі джерел немає жодного джерела.',
  SourceEnabled: 'увімкнено',
  SourceDisabled: 'вимкнено',
  SourceFromFile: 'з файлу джерел',
  SourceFromAdminBot: 'в адмін-боті',
  SourceLine: (id: string, kind: string, state: string, from: string): string => `${id} (${kind}) — ${state} ${from}`,
  SourcesUsage: 'Змінити — /source off <код>, /source on <код>, повернути з файлу джерел — /source reset <код>.',
  SourceUsage:
    'Вкажіть дію і код джерела: /source off <код>, /source on <код> або /source reset <код>. Коди — у /sources.',
  SourceUnknown: (id: string, known: string): string => `Джерела з кодом ${id} немає. Є: ${known}.`,
  SourceSwitched: (id: string, state: string): string =>
    `Джерело ${id} тепер ${state}. Діє з наступного запуску; запуск, що вже триває, завершиться як почав.`,
  SourceAlreadySwitched: (id: string, state: string): string => `Джерело ${id} й так ${state} в адмін-боті.`,
  SourceReset: (id: string, state: string): string => `Стан джерела ${id} знову з файлу джерел: ${state}.`,
  SourceAlreadyFromFile: (id: string, state: string): string => `Стан джерела ${id} й так із файлу джерел: ${state}.`,
  OutletsTitle: 'Видання, знайдені запусками:',
  NoOutlets: 'Запуски ще не знайшли жодного видання.',
  OutletOn: 'використовується',
  OutletOff: 'вимкнено',
  OutletHasFeed: 'є стрічка RSS',
  OutletNoFeed: 'стрічки RSS немає',
  OutletFeedRefused: 'сайт відмовляє в запиті стрічки RSS',
  OutletLine: (domain: string, state: string, kept: number, topics: string, feed: string): string =>
    `${domain} — ${state}; залишено в ${String(kept)} запусках; теми: ${topics}; ${feed}`,
  OutletsUsage: 'Змінити — /outlet off <домен>, /outlet on <домен>.',
  OutletUsage: 'Вкажіть дію і домен видання: /outlet off <домен> або /outlet on <домен>. Домени — у /outlets.',
  OutletUnknown: (domain: string): string => `Видання ${domain} немає серед знайдених. Список — у /outlets.`,
  OutletSwitched: (domain: string, state: string): string =>
    `Видання ${domain} тепер ${state}. Діє з наступного запуску.`,
  OutletAlreadySwitched: (domain: string, state: string): string => `Видання ${domain} й так ${state}.`,
  FeedsTitle: 'Стрічки RSS, які читає джерело rss:',
  NoFeeds: 'Джерело rss не має жодної стрічки.',
  FeedsMissingTitle: 'Видання без стрічки:',
  FeedsUsage: 'Шукати — /feeds find; додати — /feeds add <адреса>; прибрати — /feeds remove <домен>.',
  FeedOrigins: { file: 'з файлу джерел', found: 'знайдена', hand: 'додана вручну' },
  FeedMissingReasons: {
    none: 'не знайдено',
    refused: 'сайт відмовляє в запиті',
    removed: 'прибрана вручну'
  },
  FeedNotSearched: 'ще не шукали',
  FeedNotRead: 'ще не читали',
  FeedAnswered: (moment: string, items: number): string => `відповіла ${moment}, новин: ${String(items)}`,
  FeedFailed: (moment: string, reason: string): string => `не відповіла ${moment}: ${reason}`,
  FeedAdded: (domain: string, items: number): string =>
    `Стрічку видання ${domain} додано, новин у ній: ${String(items)}. Її читатимуть з наступного запуску.`,
  FeedAddedOff: (domain: string, items: number): string =>
    `Стрічку видання ${domain} додано, новин у ній: ${String(items)}. Видання вимкнено: /outlet on ${domain}.`,
  FeedRemoved: (domain: string): string => `Стрічку видання ${domain} прибрано; пошук її не поверне.`,
  FeedRefused: (domain: string): string => `Домен ${domain} заблоковано або він не стає виданням (файл джерел).`,
  FeedInFile: (domain: string): string => `Стрічка видання ${domain} — з файлу джерел; змінити її можна лише там.`,
  FeedNotAFeed: (reason: string): string => `За цією адресою стрічки немає: ${reason}`,
  FeedUnknown: (domain: string): string => `У видання ${domain} немає стрічки. Список — у /feeds.`,
  FeedSearchStarted: 'Шукаю стрічки. Це може тривати кілька хвилин.',
  FeedSearchBusy: 'Пошук стрічок уже триває.',
  FeedSearchDone: (searched: number, found: string): string =>
    `Перевірено видань: ${String(searched)}. ${found === '' ? 'Нових стрічок не знайдено.' : `Знайдено стрічки: ${found}.`}`,
  OutletsAdded: (count: number, domains: string): string =>
    `Запуски знайшли нові видання (${String(count)}): ${domains}. Вони вже використовуються для пошуку; /outlet off <домен> — прибрати одне.`
} as const

/** The periods of the counts, as the administrator reads them. */
export const PeriodLabel = {
  today: 'Сьогодні',
  last7Days: 'За 7 днів',
  last30Days: 'За 30 днів'
} as const

/** The states of a post and the outcomes of a run, in words. */
export const StateLabel = {
  composed: 'не доставлено',
  published: 'опубліковано',
  rejected: 'відхилено',
  deleted: 'видалено',
  succeeded: 'успішно',
  failed: 'помилка',
  working: 'триває',
  manual: 'вручну'
} as const
