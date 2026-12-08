[← Flows](./README.md)

# Flow 1 — First version

**Releases:** `0.1.0-dev.1`, `0.1.0-dev.2`, `0.1.0-dev.3`, `0.1.0-dev.4`, `0.1.0-dev.5`, `0.1.0-dev.6`, `0.1.0-dev.7`, `0.1.0-dev.8`, `0.1.0-dev.9`, `0.1.0-dev.10`, `0.1.0-dev.11`, `0.1.0-dev.12`, `0.1.0-dev.13`, `0.1.0-dev.14`, `0.1.0` · **Needs:** — · **Log:** [`flow-1-first-version.log.md`](./flow-1-first-version.log.md)

Delivers the first version of news-bot, from the project scaffolding to the first version run on the Oracle Cloud VM and accepted by the owner, one release of the [releases file](../releases.md)
after another, each closed by its cut, so that every checkpoint is a tagged version whose checks are green. The owner approved it on 2026-12-02, and made it seamless the same day:
the orchestrator decides every level alone and keeps a digest of its D2 to D4 decisions for the owner to review; only the owner's acceptance run (task 6.4, on the bot hosted on the VM since the owner's decision D2 of 2026-12-03) stops for the owner. The hosting is phase 7, in release `0.1.0` (step 11; the owner's decisions D3 of 2026-12-03 and 2026-12-04, in the log).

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
| 9 | tasks | `6.1`, `6.3`, `6.5`, `6.6`, `6.2a`, `6.9`, `6.10`, `6.11` | 8 | — | 22 | 5.5% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 9a | tasks | `I-11`, `8.1`, `I-9`, `I-10` | 9 | — | 16 | 4% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 9b | cut | `0.1.0-dev.5` | 9a | — | 1 | 0.7% | — | ✅ |
| 9c | tasks | `8.2`, `8.3`, `8.5`, `8.6`, `8.7` | 9b | — | 21 | 5.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 9d | cut | `0.1.0-dev.6` | 9c | — | 1 | 0.7% | — | ✅ |
| 9e | tasks | `I-12`, `6.12` | 9d | — | 5 | 1.3% | Sonnet 5.5 | ✅ |
| 9f | cut | `0.1.0-dev.7` | 9e | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9g | tasks | `I-13` | 9f | — | 2 | 0.5% | Sonnet 5.5 | ✅ |
| 9h | cut | `0.1.0-dev.8` | 9g | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9i | tasks | `I-14`, `I-15`, `6.16`, `I-22` | 9h | — | 9 | 2.3% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 9j | cut | `0.1.0-dev.9` | 9i | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9k | tasks | `I-25`, `I-18`, `I-19`, `6.13`, `I-17`, `I-16`, `8.9`, `6.14` | 9j | — | 19 | 4.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ✅ |
| 9l | cut | `0.1.0-dev.10` | 9k | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9m | tasks | `I-20`, `6.15`, `I-26`, `I-27`, `I-21`, `8.8`, `I-23` | 9l | — | 18 | 4.5% | Sonnet 5.5 | ✅ |
| 9n | cut | `0.1.0-dev.11` | 9m | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9o | tasks | `I-29`, `I-30` | 9n | — | 4 | 1% | Sonnet 5.5 | ✅ |
| 9p | cut | `0.1.0-dev.12` | 9o | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9q | tasks | `6.17` | 9n | — | 5 | 1.3% | Opus 5.5 (6.17 is C3) | ✅ |
| 9r | cut | `0.1.0-dev.13` | 9p, 9q | — | 1 | 0.7% | Sonnet 5.5 | ✅ |
| 9s | tasks | `6.4` | 9r | the owner's acceptance run on the VM's bot (6.4) | 3 | — | — | 🟡 |
| 9t | tasks | `I-32` | 9r | — | 2 | 0.5% | Sonnet 5.5 | 🟡 |
| 9u | cut | `0.1.0-dev.14` | 9t | — | 1 | 0.7% | Sonnet 5.5 | ⬜ |
| 10 | cut | `0.1.0` | 9s, 9u | — | 1 | 0.7% | — | ⬜ |
| 11 | tasks | `7.1`, `7.2`, `6.2`, `6.7`, `6.8` | 8 | the owner's confirmations in Oracle Cloud and the checks on the VM | 15 | 3.8% | Sonnet 5.5, Opus 5.5 for the C3 tasks | ⏸ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.

Step 9o (step 9 until 2026-12-04, 9e until 2026-12-05, then 9g, 9i until 2026-12-08) stops for the owner's acceptance run (task 6.4), which no worker can do: the owner runs it on a test channel with the bot hosted on the
VM, which runs `develop` (task 6.2 of step 11); the owner moved it there from their machine on 2026-12-03 (D2), so 6.4 needs 6.2. Workers build task 6.5, the admin bot's control of the schedule, task 6.9, the change of its times from the admin bot, tasks 6.10 and 6.11, the post laid out as the owner's draft (the three added 2026-12-03 at the owner's request), and task
6.6, an environment file per environment, before it, and close task 6.2a, the provisioning tooling (its live run, like the deployment guide's
steps, moved to phase 7). The merge of `0.1.0` into `main` (step 10) is 6.8's first deployment to the VM. The orchestrator accepts design record 0001 (task 3.1) and
cuts `0.1.0` (step 10, on green checks only) itself, and lists both in its digest.

Step 11 was added on 2026-12-03 (the owner's decision D3) for the hosting on the 1 GB micro VM with Podman, then release `0.2.0` with a cut of
its own (step 12); on 2026-12-04 the owner folded `0.2.0` into `0.1.0` (D3), step 12 was dropped, and steps 9 and 11 name their task ids, since
`0.1.0` now holds phases 6 and 7. Step 11 runs beside step 9's wait for the owner (it needs step 8). Each creation in Oracle Cloud waits for the
owner's confirmation; the reboot check (6.2) and the live checks of 6.7 and 6.8 are the owner's. The cut of `0.1.0` (step 10) waits for step 9o and
for the merge of 6.7's and 6.8's pull requests, so that its merge into `main` deploys by 6.8; 6.8 is done, and step 11 with it, once that first
deployment and the owner's checks after it hold.

Steps 9a to 9e were inserted on 2026-12-04 (the owner's decisions, D2): the first runs of the acceptance found that the search returns mostly news
that is not about Ukraine ([I-9](../issues/archived/I-9.md)), that a deployment never updates the owner-edited files on the VM ([I-10](../issues/archived/I-10.md)), and
that a run keeps no record of what it dropped ([I-11](../issues/archived/I-11.md)); the owner then added [phase 8](../phases/phase-8-news-sources/README.md),
several news sources, all before `0.1.0`. Step 9a builds I-11 first (its breakdown shows the effect of what follows), the sources (8.1), Tavily's
fix (I-9) and I-10, and step 9b cuts `0.1.0-dev.5`; step 9c builds the new sources (8.2, 8.3 and 8.5) and the fixed items filled by an API (8.6) or a search (8.7), and step 9d cuts `0.1.0-dev.6`;
8.4, the Google News links resolved to the article's address, left step 9c and `0.1.0` for the product backlog on 2026-12-04 (the owner's decision D3). The acceptance run
6.4 moved from step 9 to step 9e, so the owner accepts the version that ships; what 6.4 checked before (the commands, the take-down, the first two
runs) stays in its log. The VM takes `develop` with I-10 before 9e.

Steps 9e and 9f were inserted on 2026-12-05, at the owner's "Yes, fix it now": the acceptance run on `0.1.0-dev.6` found that a post of 30 items reached no channel, Telegram refusing a message of more than 100 formatting entities ([I-12](../issues/archived/I-12.md)). Step 9e fixes I-12 and builds 6.12, the resend of a post that reached no channel from the admin bot (added the same day at the owner's request, in `0.1.0`, so that the refused post can be sent again), and step 9f cuts `0.1.0-dev.7`; the acceptance run 6.4 moved from step 9e, which had not started, to step 9g, since the check of a flow takes one letter after a step's number and the letters rise, so no step fits between 9d and 9e. What 6.4 checked on `0.1.0-dev.6` stays in its log.

Steps 9g and 9h were inserted on 2026-12-05 too, at the owner's "Yes, add and fix": the resend of that post on `0.1.0-dev.7` was refused again with `ENTITIES_TOO_LONG` though it was split under 100 entities, Telegram also limiting the size of a message's formatting data, its links' addresses first ([I-13](../issues/archived/I-13.md), measured against the Bot API). Step 9g fixes I-13 and step 9h cuts `0.1.0-dev.8`; the acceptance run 6.4 moved from step 9g, which had not started, to step 9i. What 6.4 checked on `0.1.0-dev.7` stays in its log.

Steps 9i to 9n were inserted on 2026-12-08, from the owner's findings in the acceptance run on `0.1.0-dev.8` and the analysis of its runs, all of it before `0.1.0` (the owner's word). Step 9i comes first and alone because the bot has published nothing since 2026-12-06 19:00 ([I-14](../issues/archived/I-14.md), [I-15](../issues/archived/I-15.md)), and step 9j cuts `0.1.0-dev.9` for the VM. Step 9k changes the post and step 9l cuts `0.1.0-dev.10`; step 9m changes the search and its sources and step 9n cuts `0.1.0-dev.11`. The acceptance run 6.4 moved from step 9i to the last step before `0.1.0`, so the owner accepts the version that ships; what 6.4 checked on `0.1.0-dev.8` is in the flow's log. Steps 9o and 9p were inserted the same day, after the first run of `0.1.0-dev.11` failed ([I-29](../issues/archived/I-29.md)), and steps 9q and 9r for `/clear` (6.17), at the owner's request; the acceptance is step 9s.
