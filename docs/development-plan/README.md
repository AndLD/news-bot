# Development plan

The plan of news-bot: phases of tasks, each task one pull request. The method is the [plan method](../../harness/core/plan/README.md).

**Phase status legend:** ⬜ not started · 🟡 in progress · ✅ done. A phase's status is kept in the summary table and in the phase file, and
is updated in the change that starts or finishes it.

**Task status** is tracked per task in the task files of each phase folder. Each phase and each task has an append-only **log** so it can be resumed in a new session. The defects and improvements found in use are not a phase: they are the [issue queue](./issues/README.md).

**Estimation scale:** story points (SP), Fibonacci; 1 SP is about half a developer-day or one focused agent session; estimates include the tests the definition of done requires.

**Summary** (written from the phase files by `harness plan summary`; edit a phase file, not this table)

<!-- plan-summary:start -->
| Phase | Theme | Story points | Status |
| ----- | ----- | ------------ | ------ |
|  | **Total** | **0** | |
<!-- plan-summary:end -->

<!-- plan-issues:start -->
**Issue queue** (not a phase; its size is not in the totals above): [0 open](./issues/README.md), 0 SP; 0 archived.
<!-- plan-issues:end -->

---

## Resuming work in a new session

"Start Phase N", "Continue Phase N", "Work the issue queue", "Fix I-<n>"; the phrase approves the pull requests of the named phases and issues. The session reads the phase index and the file of its task first (the session protocol of the method); to work the issue queue it reads the [open issues](./issues/README.md) and the file of the issue.

---

## Contents

<!-- plan-contents:start -->

<!-- plan-contents:end -->
