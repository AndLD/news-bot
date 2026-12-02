[← Phase 2 — Domain model and the store](./README.md)

# Phase 2 — Domain model and the store — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### YYYY-MM-DD — short summary
- **Branch:** `<branch>` — done | WIP (what remains, what is uncommitted or unpushed)
- **Decisions / deviations from the plan:** …
- **Problems / blockers / findings:** …
- **Next step:** the exact next action
- **Verify with:** commands that show the current state is healthy

### 2026-12-02 — Phase closed
- **Branch:** `docs/finish-phases-1-2` — done; tasks 2.1–2.5 merged by #16–#20.
- **Decisions / deviations from the plan:** none at the close; the tasks' own are in their logs.
- **Problems / blockers / findings:** exit criteria, checked on a clean `develop` (a5484f4): the entities and the time-window rule have unit tests over the cases of the specification (2.1, 2.2); the process refuses an invalid criteria, topic or template file with an `OwnerFileError` naming the file and the dotted field (2.3); the repositories of search runs, news items and posts pass their integration tests against the MongoDB container (2.4, 2.5). `test:coverage` 100 %, 171 tests; `e2e` green. All hold.
- **Next step:** step 2 of flow 1, the cut of `0.1.0-dev.1`.
- **Verify with:** `npm run test:coverage && npm run e2e`
