[← Stack](./stack.md) · rules: [`AGENTS.md`](../../AGENTS.md)

# End-to-end coverage matrix

Every user flow of the product and the end-to-end spec that holds it ([stack §4](./stack.md#4-test-tooling)). A task that builds or changes a
flow writes or updates its spec and its row here, and `npm run e2e` passes ([stack §5](./stack.md#5-definition-of-done-stack-items)). The specs
live in `packages/bot/test/e2e/`; how to write one is in [its README](../../packages/bot/test/e2e/README.md).

| Flow | What the spec checks | Spec | Task | Status |
| ---- | -------------------- | ---- | ---- | ------ |
| The process starts and stops (the harness's smoke) | the process starts from the example environment against the stubs and the MongoDB container, the admin bot polls for updates and reads a queued one, SIGTERM stops it with exit code 0 | `smoke.test.ts` | 1.8 | ✅ |
| The controlled clock (the harness) | the process reads the seeded time, and the time the spec sets | `controlled-clock.test.ts` | 1.8 | ✅ |
| The scheduled digest | at a scheduled time the stub Telegram receives the media and the digest in every channel, in topic order and within the news limit | – | [4.6](../development-plan/phases/phase-4-post-publishing/4.6.md) | ⬜ |
| The retention deletion | after the retention period every message of a post is deleted from every channel, and the post is marked deleted | – | [5.2](../development-plan/phases/phase-5-retention-and-admin-bot/5.2.md) | ⬜ |
| The statistics in the admin bot | each statistic, asked by an administrator and by a stranger | – | [5.5](../development-plan/phases/phase-5-retention-and-admin-bot/5.5.md) | ⬜ |
| The take-down of a post in the admin bot | a published post taken down by its post id: every message deleted, the post marked deleted | – | [5.6](../development-plan/phases/phase-5-retention-and-admin-bot/5.6.md) | ⬜ |

Status: ⬜ no spec yet · ✅ the spec passes in CI (the job `packages/bot end-to-end`).
