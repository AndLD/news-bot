[← Development plan](../../README.md)

# Phase 5 — Retention and the admin bot (19 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Posts leave the networks after the retention period, and the administrators of the admin chat read statistics and take a post down through the admin bot, in Ukrainian ([publishing: deletion after the retention period](../../../product/publishing.md#deletion-after-the-retention-period), [administration](../../../product/administration.md)).

**Execution order:** 5.3 and 5.4 do not need 5.1 and may go before it.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [5.1](./5.1.md) | Delete a post from every channel and mark it deleted in the store | C2 | 3 | ✅ |
| [5.2](./5.2.md) | Delete the published posts older than the retention period on a schedule, with its end-to-end spec | C2 | 2 | ⬜ |
| [5.3](./5.3.md) | Answer only the members of the admin chat in the admin bot, by long polling, in Ukrainian | C2 | 3 | ✅ |
| [5.4](./5.4.md) | Query the statistics: counts by period, the last runs, the posts of each channel and the recent posts | C2 | 5 | ✅ |
| [5.5](./5.5.md) | Show the statistics in the admin bot, with their end-to-end spec | C2 | 3 | ⬜ |
| [5.6](./5.6.md) | Take a post down by its post id in the admin bot, with its end-to-end spec | C2 | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The end-to-end specs pass: after the retention period every message of a post is deleted from every channel and the post is marked deleted in the store; an administrator gets each statistic and takes a post down by its post id; a person outside the admin chat gets no answer.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
