[← Phase 10 — Service foundation](./README.md)

# Phase 10 — Service foundation — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-12 — tasks 10.1 to 10.10 built by step 2 of flow 2; one check of 10.6 remains
- **Branch:** one per task, all merged into `develop`
- **Decisions / deviations from the plan:** the repository's required checks stay `verify` and `pr-title`: `verify` waits for every job, so the ruleset needed no change. Each task's log holds its own decisions.
- **Problems / blockers / findings:** 10.6 is 🟡: Podman is not installed on the owner's machine (the stack starts under Podman in CI and under Docker on the machine). Found and not fixed: `npm audit` reports a critical advisory of the `mongodb` 6 driver of `packages/bot`; the framework's local gate matches only one-segment package folders, so every push runs the tests of all workspaces.
- **Next step:** the check of [10.6](./10.6.log.md) under Podman on the owner's machine, then close the phase and cut `0.2.0-dev.1`.
