[← Stack](./stack.md) · rules: [`AGENTS.md`](../../AGENTS.md)

# End-to-end coverage matrix

Every user flow of the product and the end-to-end spec that holds it ([stack §4](./stack.md#4-test-tooling)). A task that builds or changes a
flow writes or updates its spec and its row here, and `npm run e2e` passes ([stack §5](./stack.md#5-definition-of-done-stack-items)). The specs
live in `packages/bot/test/e2e/`; how to write one is in [its README](../../packages/bot/test/e2e/README.md).

| Flow | What the spec checks | Spec | Task | Status |
| ---- | -------------------- | ---- | ---- | ------ |
| The process starts and stops (the harness's smoke) | the process starts from the example environment against the stubs and the MongoDB container, the admin bot polls for updates and reads a queued one, SIGTERM stops it with exit code 0 | `smoke.test.ts` | 1.8 | ✅ |
| The controlled clock (the harness) | the process reads the seeded time, and the time the spec sets | `controlled-clock.test.ts` | 1.8 | ✅ |
| The scheduled search run | at a scheduled time the process searches Tavily, selects and deduplicates with Gemini, stores the news items (the excluded, the out-of-scope and the duplicates left out) and records the run; an answer of Gemini that the model is overloaded (503) is tried again and the run succeeds; a failed run is recorded with its error, stores nothing, and the next run covers its window | `scheduled-search.test.ts` | [3.8](../development-plan/phases/phase-3-news-search/3.8.md) | ✅ |
| The scheduled digest | at a scheduled time the stub Telegram receives the media and the digest in every channel (a channel that fails does not stop the other), laid out as the owner's draft (the header with the weekday, a collapsed quote per topic, the source as the link, the footer; task [6.10](../development-plan/phases/phase-6-deployment/6.10.md)), in topic order, the media first when the template has one, and the post is stored with the ids of its messages; a post that fails the language check twice is stored as rejected and sends nothing | `scheduled-digest.test.ts` | [4.6](../development-plan/phases/phase-4-post-publishing/4.6.md) | ✅ |
| The retention deletion | after the retention period every message of a post is deleted from every channel, and the post is marked deleted; a recent post is left; with the switch off nothing is deleted | `retention-deletion.test.ts` | [5.2](../development-plan/phases/phase-5-retention-and-admin-bot/5.2.md) | ✅ |
| The statistics in the admin bot | each statistic (counts, runs, channels, recent posts) in Ukrainian, asked by an administrator; a stranger and a former member get no answer | `admin-statistics.test.ts` | [5.5](../development-plan/phases/phase-5-retention-and-admin-bot/5.5.md) | ✅ |
| The take-down of a post in the admin bot | a published post taken down by its post id: every message deleted (the media of a channel that missed the post included), the post marked deleted; an unknown id, a post already deleted and a failed deletion are answered; a stranger deletes nothing | `admin-take-down.test.ts` | [5.6](../development-plan/phases/phase-5-retention-and-admin-bot/5.6.md) | ✅ |
| The pause, the resume and the run now in the admin bot | with the schedule paused a time of the schedule passes with no run, and the pause outlives a restart; `/resume` brings the next time back and it publishes; `/run` publishes a post at once while paused, answers when it starts and when it ends, and the run is stored and shown in `/runs` as manual | `admin-pause-run.test.ts` | [6.5](../development-plan/phases/phase-6-deployment/6.5.md) | ✅ |
| The times of the schedule in the admin bot | `/schedule` sets a time just ahead, which the running process arms without a restart, and a run starts and publishes at it; `/schedule` shows the times and where they come from; `/schedule reset` brings `SEARCH_SCHEDULE` back | `admin-schedule-times.test.ts` | [6.9](../development-plan/phases/phase-6-deployment/6.9.md) | ✅ |

Status: ⬜ no spec yet · ✅ the spec passes in CI (the job `packages/bot end-to-end`).
