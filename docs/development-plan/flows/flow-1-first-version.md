[← Flows](./README.md)

# Flow 1 — First version

**Releases:** `0.1.0-dev.1`, `0.1.0-dev.2`, `0.1.0-dev.3`, `0.1.0-dev.4`, `0.1.0`, `0.2.0` · **Needs:** — · **Log:** [`flow-1-first-version.log.md`](./flow-1-first-version.log.md)

Delivers the first version of news-bot, from the project scaffolding to the first version run on the Oracle Cloud VM and accepted by the owner, one release of the [releases file](../releases.md)
after another, each closed by its cut, so that every checkpoint is a tagged version whose checks are green. The owner approved it on 2026-12-02, and made it seamless the same day:
the orchestrator decides every level alone and keeps a digest of its D2 to D4 decisions for the owner to review; only the owner's acceptance run (task 6.4, on the bot hosted on the VM since the owner's decision D2 of 2026-12-03) stops for the owner. The hosting moved to phase 7 and release `0.2.0`, which this flow does not take (the owner's decision D3 of 2026-12-03, in the log).

## Settings

The orchestrator reads this block (the procedure `run-flow`); a setting left out takes its default. Change a setting in its own commit, with a log entry that says why.

```json
{
  "mode": "seamless",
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
| 1 | tasks | `0.1.0-dev.1` | — | — | 36 | 9% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 2 | cut | `0.1.0-dev.1` | 1 | — | 1 | 0.7% | — | ✅ |
| 3 | tasks | `0.1.0-dev.2` | 2 | — | 26 | 6.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 4 | cut | `0.1.0-dev.2` | 3 | — | 1 | 0.7% | — | ✅ |
| 5 | tasks | `0.1.0-dev.3` | 4 | — | 22 | 5.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 6 | cut | `0.1.0-dev.3` | 5 | — | 1 | 0.7% | — | ✅ |
| 7 | tasks | `0.1.0-dev.4` | 6 | — | 19 | 4.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 8 | cut | `0.1.0-dev.4` | 7 | — | 1 | 0.7% | — | ✅ |
| 9 | tasks | `0.1.0` | 8 | the owner's acceptance run on the VM's bot (6.4) | 25 | 6.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⏸ |
| 10 | cut | `0.1.0` | 9 | — | 1 | 0.7% | — | ⬜ |
| 11 | tasks | `0.2.0` | 8 | the owner's confirmations in Oracle Cloud and the checks on the VM | 15 | 3.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⏸ |
| 12 | cut | `0.2.0` | 10, 11 | — | 1 | 0.7% | — | ⬜ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

Step 9 stops for the owner's acceptance run (task 6.4), which no worker can do: the owner runs it on a test channel with the bot hosted on the
VM, which runs `develop` (task 6.2 of step 11); the owner moved it there from their machine on 2026-12-03 (D2), so step 9's 6.4 needs 6.2. Workers build task 6.5, the admin bot's control of the schedule, task 6.9, the change of its times from the admin bot, tasks 6.10 and 6.11, the post laid out as the owner's draft (the three added 2026-12-03 at the owner's request), and task
6.6, an environment file per environment, before it, and close task 6.2a, the provisioning tooling (its live run, like the deployment guide's
steps, moved to phase 7). The merge of `0.1.0` into `main` (step 10) deploys nothing: the hosting is release `0.2.0`, outside this flow. The orchestrator accepts design record 0001 (task 3.1) and
cuts `0.1.0` (step 10, on green checks only) itself, and lists both in its digest.

Steps 11 and 12 were added on 2026-12-03 (the owner's decision D3): the hosting, release `0.2.0`, comes back into this flow on the 1 GB micro VM
with Podman. Step 11 runs beside step 9's wait for the owner (it needs step 8, not step 10): its pull requests touch only the deployment scripts and
documents, so the cut of `0.1.0` may carry them unused. Each creation in Oracle Cloud waits for the owner's confirmation, and the owner runs `--apply`
when the auto mode refuses it to an agent; the reboot check (6.2) and the live checks of 6.7 and 6.8 are the owner's. Step 12 cuts `0.2.0` after
`0.1.0`, and its merge into `main` is 6.8's first deployment.
