[← Development plan](../README.md)

# Risk register

What could go wrong with news-bot and what is done about it. A risk is a thing that may happen and would cost something; a thing that has
already happened is not a risk: it is a task of a phase or an issue of the [queue](../issues/README.md), and its row here is closed with a link to it.

## Rules

- **One row per risk**, numbered `R<n>` in the order they are found. The number is permanent: never renumber, never reuse it. Other documents cite it.
- **Likelihood and impact** are `low`, `medium` or `high`. A risk that is `high` in both has a mitigation that a task carries out, and the row names the task.
- **Mitigation** is what lowers the likelihood or the impact (not "be careful"); a risk that is accepted says so, with the reason.
- **Owner** is the person who watches the risk.
- **Status** is `open`, `mitigated` (the mitigation is done and the risk is low) or `closed` (it can no longer happen, or it happened and became a task). A closed row stays, so the history is not lost.
- **Reviewed** is the date of the last review. Every row is reviewed when a phase finishes, and a new risk is added in the change that finds it.
- A decision that was made to avoid a risk is a design record ([the decision records](./decisions/README.md)) that the row links.

## Register

| ID | Risk | Likelihood | Impact | Mitigation | Owner | Status | Reviewed |
| -- | ---- | ---------- | ------ | ---------- | ----- | ------ | -------- |
| R1 | The searches of a day exceed the free tier of Tavily, or its terms change, and search runs fail | medium | medium | Design record 0001 ([3.1](../phases/phase-3-news-search/3.1.md)) sets the queries and credits of a run within the tier; [6.4](../phases/phase-6-deployment/6.4.md) measures the real use; a failed run keeps its window, so the next run covers it within the look-back limit | owner | open | 2026-12-02 |
| R2 | The free tier of Gemini is limited, changed or withdrawn, or the model is retired, and selection, writing and the language check stop | medium | high | The model name is configuration and the model is behind the `LanguageModel` port ([3.3](../phases/phase-3-news-search/3.3.md)), with backoff on rate limits; record 0001 budgets the requests of a run; [6.4](../phases/phase-6-deployment/6.4.md) measures them | owner | open | 2026-12-02 |
| R3 | The model judges the criteria wrongly: a report of a shelling or of combat is published, or an item gets the wrong topic | medium | high | The labelled fixture of [3.4](../phases/phase-3-news-search/3.4.md) is run against the real model before release; the prompts are in one module; an administrator takes a bad post down ([5.6](../phases/phase-5-retention-and-admin-bot/5.6.md)) | owner | open | 2026-12-02 |
| R4 | A post states something the sources do not say, or links a page that does not exist, because the model wrote it | medium | high | The links and sources of a post come from the search answers, never from the model, and the template renders them ([4.2](../phases/phase-4-post-publishing/4.2.md)); the language check ([4.3](../phases/phase-4-post-publishing/4.3.md)) and the take-down ([5.6](../phases/phase-5-retention-and-admin-bot/5.6.md)) | owner | open | 2026-12-02 |
| R5 | Deduplication fails: one story appears twice, or two stories are merged into one | medium | medium | Links are matched deterministically before the model compares events; the cases are tested within a run and across runs ([3.5](../phases/phase-3-news-search/3.5.md)) | owner | open | 2026-12-02 |
| R6 | Posts stay on a channel after the retention period because the publisher lacks the right to delete them (Telegram's 48-hour limit) | medium | medium | The setup guide makes the publisher an admin with the right to delete ([6.3](../phases/phase-6-deployment/6.3.md)); a failed deletion is recorded and retried ([5.1](../phases/phase-5-retention-and-admin-bot/5.1.md)); the statistics show what was deleted ([5.5](../phases/phase-5-retention-and-admin-bot/5.5.md)) | owner | open | 2026-12-02 |
| R7 | The Oracle Cloud Always Free VM is reclaimed, has no free capacity, or the account is closed, and news-bot stops | medium | high | The process is a container image ([6.1](../phases/phase-6-deployment/6.1.md)) and all state is in the hosted MongoDB, so a new VM or another host runs it from the guide ([6.2](../phases/phase-6-deployment/6.2.md)), which also names the free shapes and what keeps a VM from being reclaimed as idle | owner | open | 2026-12-02 |
| R8 | The free hosted MongoDB reaches its storage limit | low | medium | The store keeps text only; the size is checked in the acceptance run ([6.4](../phases/phase-6-deployment/6.4.md)); purging old records from the store is a decision of the owner when it nears the limit | owner | open | 2026-12-02 |
| R9 | A bot token or an API key leaks through a log, a fixture or the repository, and someone posts on the channels | low | high | Secrets come only from the environment, are redacted from the logs ([1.6](../phases/phase-1-project-scaffolding/1.6.md)), are never in fixtures ([stack §4](../../engineering/stack.md#4-test-tooling)), and live on the VM only ([6.2](../phases/phase-6-deployment/6.2.md)); the harness's security check scans the repository | owner | open | 2026-12-02 |
| R10 | Someone outside the admin chat uses the admin bot and takes posts down | low | high | Every update is checked against the membership of the admin chat, with tests of a member, a former member and a stranger ([5.3](../phases/phase-5-retention-and-admin-bot/5.3.md)) | owner | open | 2026-12-02 |
| R11 | The integration and end-to-end tests that need Docker are slow or flaky, and the gates get skipped | low | medium | One container per run with a database per worker ([1.7](../phases/phase-1-project-scaffolding/1.7.md)); stub servers instead of the real services ([1.8](../phases/phase-1-project-scaffolding/1.8.md)) | owner | open | 2026-12-02 |
| R12 | Runs are missed or doubled around a restart or a change of daylight saving time | low | medium | The time-window rule covers gaps and failed runs ([2.2](../phases/phase-2-domain-and-store/2.2.md)); the schedule runs in `Europe/Kyiv`, one run at a time, tested across a change of time ([3.7](../phases/phase-3-news-search/3.7.md)) | owner | open | 2026-12-02 |
