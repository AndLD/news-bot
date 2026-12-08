# Development plan

The plan of news-bot's first version: phases of tasks, each task one pull request. The method is the [plan method](../../harness/core/plan/README.md).
The phases build from the bottom up: the quality gates first, then the domain and the store, then the news search, the post and its publishing,
the retention and the admin bot, and the deployment last, so that every phase ships green and each one uses only what the phases before it
delivered.

**Phase status legend:** ⬜ not started · 🟡 in progress · ✅ done. A phase's status is kept in the summary table and in the phase file, and
is updated in the change that starts or finishes it.

**Task status** is tracked per task in the task files of each phase folder. Each phase and each task has an append-only **log** so it can be resumed in a new session. The defects and improvements found in use are not a phase: they are the [issue queue](./issues/README.md).

**Estimation scale:** story points (SP), Fibonacci; 1 SP is about half a developer-day or one focused agent session; estimates include the tests the definition of done requires.

**Summary** (written from the phase files by `harness plan summary`; edit a phase file, not this table)

<!-- plan-summary:start -->
| Phase | Theme | Story points | Agent complexity | Status |
| ----- | ----- | ------------ | ---------------- | ------ |
| 1 | Project scaffolding | 22 | C1–C3 | ✅ Done |
| 2 | Domain model and the store | 14 | C2 | ✅ Done |
| 3 | News search | 26 | C2–C3 | ✅ Done |
| 4 | Post and Telegram publishing | 22 | C1–C3 | ✅ Done |
| 5 | Retention and the admin bot | 19 | C2 | ✅ Done |
| 6 | Run the first version and accept it | 45 | C1–C3 | ⬜ Not started |
| 7 | Hosting on the Oracle Cloud Always Free VM | 15 | C2–C3 | 🟡 In progress |
| 8 | News sources: several sources at once, Google News, outlets' RSS feeds, the outlets found by the runs, and fixed items filled by an API or a search | 33 | C2–C3 | 🟡 In progress |
|  | **Total of Phases 1–8** | **196** | | |
<!-- plan-summary:end -->

<!-- plan-issues:start -->
**Issue queue** (not a phase; its size is not in the totals above): [7 open](./issues/README.md), 10 SP, 1 in progress; 22 archived.
<!-- plan-issues:end -->

**Order of development.** The [releases file](./releases.md); within a phase, the `Needs` of each task give the order.

<!-- plan-releases:start -->
Current release: `0.1.0-dev.1` (🏷 a development version cut). Next: `0.1.0-dev.12` (⬜ planned). The order of the releases and of their tasks: [releases](./releases.md). The flows that run them: [flows](./flows/README.md).
<!-- plan-releases:end -->

---

## Scope definition

The first version of the [product specification](../product/README.md#versions-of-the-product): the search runs on the schedule with their
criteria and deduplication, one post per run as a digest by topic in checked Ukrainian, publishing to Telegram channels only, the deletion after
the retention period, and the admin bot with its statistics and take-down; it runs on the Oracle Cloud Always Free VM (`0.1.0`, with [phase 7](./phases/phase-7-hosting/README.md)) with every external
service on a free tier ([stack](../engineering/stack.md#1-tech-stack-and-test-tooling)).

Excluded: Instagram, Facebook, Threads and X, and video for YouTube and TikTok (the [product backlog](../product/backlog.md)); any web page or
dashboard.

---

## Gates

Before the first version is used for real channels:

- Every core user flow has its end-to-end spec: the scheduled digest (4.6), the retention deletion (5.2), the statistics (5.5) and the take-down (5.6).
- The CI runs every check of the definition of done on each pull request (1.5, 1.8).
- The search design and its free-tier budget are accepted (3.1).
- The acceptance run on the owner's machine, with the free-tier use measured, passes (6.4); the deployment guide is followed on the VM (6.2) in phase 7.

---

## Resuming work in a new session

"Start Phase N", "Continue Phase N", "Work the issue queue", "Fix I-<n>"; the phrase approves the pull requests of the named phases and issues. The session reads the phase index and the file of its task first (the session protocol of the method); to work the issue queue it reads the [open issues](./issues/README.md) and the file of the issue.

---

## Contents

- Cross-cutting: the [risk register](./cross-cutting/risk-register.md), the [design records](./cross-cutting/decisions/README.md), the
  [definition of done](../../harness/core/plan/definition-of-done.md) and the [guiding principles](../../harness/core/plan/guiding-principles.md).
- Work logs: each phase's `log.md` in its folder, linked from its index, and a log beside each task.
- Records of the work no task covers: the [off-plan record](./off-plan/README.md).
- Phases (written by the plan-summary command):

<!-- plan-contents:start -->
- [Phase 1 — Project scaffolding (22 SP)](./phases/phase-1-project-scaffolding/README.md)
- [Phase 2 — Domain model and the store (14 SP)](./phases/phase-2-domain-and-store/README.md)
- [Phase 3 — News search (26 SP)](./phases/phase-3-news-search/README.md)
- [Phase 4 — Post and Telegram publishing (22 SP)](./phases/phase-4-post-publishing/README.md)
- [Phase 5 — Retention and the admin bot (19 SP)](./phases/phase-5-retention-and-admin-bot/README.md)
- [Phase 6 — Run the first version and accept it (45 SP)](./phases/phase-6-deployment/README.md)
- [Phase 7 — Hosting on the Oracle Cloud Always Free VM (15 SP)](./phases/phase-7-hosting/README.md)
- [Phase 8 — News sources: several sources at once, Google News, outlets' RSS feeds, the outlets found by the runs, and fixed items filled by an API or a search (33 SP)](./phases/phase-8-news-sources/README.md)
<!-- plan-contents:end -->
