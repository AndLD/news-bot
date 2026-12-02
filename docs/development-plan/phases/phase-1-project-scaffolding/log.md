[← Phase 1 — Project scaffolding](./README.md)

# Phase 1 — Project scaffolding — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### YYYY-MM-DD — short summary
- **Branch:** `<branch>` — done | WIP (what remains, what is uncommitted or unpushed)
- **Decisions / deviations from the plan:** …
- **Problems / blockers / findings:** …
- **Next step:** the exact next action
- **Verify with:** commands that show the current state is healthy

### 2026-12-02 — Phase closed
- **Branch:** `docs/finish-phases-1-2` — done; tasks 1.1–1.8 merged by #8–#15.
- **Decisions / deviations from the plan:** none at the close; the tasks' own are in their logs (1.5: the coverage gate of the total is Jest's in the `bot` job, not the merge's in `verify`).
- **Problems / blockers / findings:** exit criteria, checked on a clean `develop` (a5484f4): `npm ci`, `typecheck`, `lint`, `check:boundaries`, `test:coverage` (100 %, 24 suites, 171 tests, MongoDB in a container) and `npm run e2e` (2 specs, 3 tests) pass. `verify` turned red on a planted failing test (run 46925486125, task 1.5); an import against the layers fails `check:boundaries` (planted in 1.4), which the `static` job runs and `verify` needs; it was not pushed to CI on its own. The e2e smoke spec starts the process from `.env.example` values against the stubs and stops it on SIGTERM. All hold.
- **Next step:** step 2 of flow 1, the cut of `0.1.0-dev.1`.
- **Verify with:** `npm ci && npm run typecheck && npm run lint && npm run check:boundaries && npm run test:coverage && npm run e2e`
