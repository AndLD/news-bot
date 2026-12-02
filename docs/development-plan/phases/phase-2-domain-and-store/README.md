[← Development plan](../../README.md)

# Phase 2 — Domain model and the store (14 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The concepts of the [glossary](../../../product/glossary.md) as typed entities with their pure rules, the owner-edited files loaded and validated, and the MongoDB repositories that keep search runs, news items and posts. The search and the publishing phases build on these without touching the store's shape.

<!-- phase-tasks:start -->
| # | Task | SP | Status |
| - | ---- | -- | ------ |
| [2.1](./2.1.md) | Model the domain: news item, post, search run, channel and topic, with typed constants for every state | 3 | ⬜ |
| [2.2](./2.2.md) | Compute the time window of a search run from the last successful run and the look-back limit | 2 | ⬜ |
| [2.3](./2.3.md) | Load and validate the owner-edited files: search criteria, topic list and template, with the first version's content | 3 | ⬜ |
| [2.4](./2.4.md) | Store search runs and news items in MongoDB, with the indexes the search needs | 3 | ⬜ |
| [2.5](./2.5.md) | Store posts with their post ids, news items, states and the message ids of every channel | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done.

**Exit criteria:** The entities and the time-window rule have unit tests over every case of the specification; the process refuses to start on an invalid criteria, topic or template file and names the file and the field; the repositories pass their integration tests against the MongoDB container.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
