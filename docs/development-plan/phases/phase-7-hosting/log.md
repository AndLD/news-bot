[← Phase 7 — Hosting on the Oracle Cloud Always Free VM](./README.md)

# Phase 7 — Hosting on the Oracle Cloud Always Free VM — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-03 — the phase is split off phase 6
- **Branch:** `docs/replan-hosting-phase-7` — done
- **Decisions / deviations from the plan:** the owner's decision D3 (flow 1's log, 2026-12-03 21:35): `0.1.0` runs locally, because Oracle Cloud had no Always Free Arm capacity in `eu-milan-1`. The open hosting tasks 6.2, 6.7 and 6.8 moved here with their logs and ids; 6.2a's live run became 7.1 (6.2a stays in phase 6, done, 2 SP).
- **Next step:** none until capacity is there; then 7.1.

### 2026-12-09 — Phase closed
- **Branch:** `docs/flow-1-step-10` — done; all tasks merged, 6.8 the last.
- **Exit criteria:** the process runs on the VM and survives a restart of it (6.2's log); the stop and the start through the gate, and a deployment that respects the stop (6.7's log, 2026-12-04), and the workflow itself with `status`; a push to `main` deployed `0.1.0` (6.8's log). The previous image put back after a failed health check is held by the stubbed tests and was not tried live.
- **Next step:** none in this phase.
