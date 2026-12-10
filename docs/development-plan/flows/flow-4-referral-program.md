[← Flows](./README.md)

# Flow 4 — Referral program

**Releases:** `0.4.0` · **Needs:** flow 3 · **Log:** [`flow-4-referral-program.log.md`](./flow-4-referral-program.log.md)

Delivers release `0.4.0` of the [releases file](../releases.md), the referral program, on the promo codes of `0.3.0`. Its design record (20.1) stops for the owner. Planned on 2026-12-09; the owner has not approved it yet.

## Settings

The orchestrator reads this block (the procedure `run-flow`); a setting left out takes its default. Change a setting in its own commit, with a log entry that says why.

```json
{
  "mode": "brainstorm",
  "askAt": "D2",
  "executor": "session",
  "reuse": "auto",
  "commits": "per-step",
  "commands": "any",
  "permissions": {
    "mode": "auto",
    "allow": ["Bash", "Edit", "Write", "Read", "Glob", "Grep", "Agent"]
  },
  "usage": {
    "subscription": "local",
    "stopAt": { "fiveHour": 85, "weekly": 90 },
    "safetyFactor": 1.2,
    "maxWaitMinutes": 300
  }
}
```

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | `0.4.0` | — | the owner's acceptance of record 0012 (20.1) | 14 | 3.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⬜ |
| 2 | cut | `0.4.0` | 1 | D3: the final cut | 1 | 0.7% | Sonnet 5.5 | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
