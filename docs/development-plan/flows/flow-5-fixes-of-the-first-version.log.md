[← Flow 5 — Fixes of the first version](./flow-5-fixes-of-the-first-version.md)

# Flow 5 — Fixes of the first version — log

Append-only log of this flow, written by its orchestrator (the procedure `run-flow`); newest entry at the bottom. It is the record of the flow: a
session that continues the flow reads the flow file, the tail of this log and the current step report, nothing older.

## Entry templates

```markdown
### YYYY-MM-DD HH:MM — running
- **Orchestrator:** <the session that runs the flow (the claim: one orchestrator per flow)> · **Mode:** <brainstorm | seamless> · **Steps:** <from> to <last>
- **Usage:** <5-hour and weekly window, in %, with their reset times, or "not read"; `harness flow sample <n> flow-start` prints the line>

### YYYY-MM-DD HH:MM — step <#> started
- **Executor:** <session | cli | subagent | manual> <, reused from step <#>> <, the fallback of <the planned executor>: <why>, when it is not the step's own> · **Worker:** <the worker's id, which continues it> · **Account:** <the account it runs on, or —> · **Model:** <model and effort> · **Permissions:** <the permission mode it starts in, the mode of the flow's `permissions` setting; left out when the flow sets none> · **Estimate:** <SP, % of the weekly window>
- **Usage before:** <the line `harness flow sample <n> step-start <#>` prints: each window's percent and reset time>

### YYYY-MM-DD HH:MM — step <#> ended: <done | partial | blocked>
- **Usage after:** <the line `harness flow sample <n> step-end <#>` prints> · **Measured:** <what the step used, against its estimate> · **Pull requests merged:** <links> · **Ids done:** <ids>
- **Report:** <the worker's step report, in short: deviations, reports filed, the next step>

### YYYY-MM-DD HH:MM — decision <D0–D4>: <the question>
- **Options:** <a, b, c>
- **Own analysis** (written before the worker's recommendation was read): <the pick and why, from the plan and the design>
- **Worker's recommendation:** <the pick and its argument>
- **Choice:** <the option> · **Decided by:** <orchestrator | owner> <; when the picks differ: why the worker's argument does or does not hold>

### YYYY-MM-DD HH:MM — handoff: <why: the context limit, or a restart between flows>
- **State:** <the steps done and the one running, as `harness flow status <n>` shows them> · **Decisions:** <those of this session, each with a link to its entry, or none>
- **Next step:** <the exact next step: its number and the command that starts it> · **Waiting for:** <what the session waited for (a worker, the owner, a usage reset), or nothing>
- **Context:** <the orchestrator's context in percent of its window, or "not read"> · **Continued by:** <the new orchestrator session, by the executor of the order that started it>

### YYYY-MM-DD HH:MM — stop: <waits for the owner | finished | usage | escalation>
- **Digest:** done <…>; decided alone <the D2–D4 decisions, each with a link to its entry>; usage <…>; next <the exact next step>
```

## Entries

### 2026-12-12 11:00 — decision D2: the mode is seamless
- **Options:** brainstorm (the orchestrator asks the owner from `askAt` up); seamless (it decides every level and keeps a "review later" digest of its D2 to D4 decisions)
- **Own analysis:** the owner's choice; the stops of the Steps table hold whatever the mode, and so do the hard limits of the procedure `run-flow`
- **Choice:** seamless · **Decided by:** owner (2026-12-12)

### 2026-12-12 00:45 — running
- **Orchestrator:** local_d9fa96e1 (the desktop app's session "Run flow 5"), account 1, Opus 5.5 · **Mode:** seamless · **Steps:** 1 to 2
- **Usage:** 5-hour 19% (resets 2026-12-12T01:39:59Z) · weekly 45% (resets 2026-12-15T06:59:59Z)

### 2026-12-12 00:45 — decision D0: flow 1 counts as finished
- **Why:** `flow status 5` says it waits for flow 1, whose step 11 the repository shows 🟡 only because 7.1 was live work on the VM with no pull request of its own; flow 1's log ends with "stop: the flow is done" and `v0.1.0` is tagged and deployed. **Decided by:** orchestrator, D0

### 2026-12-12 00:45 — decision D1: the order of step 1 around its stop
- **Options:** the analyses of I-35 and I-33, then stop until the owner reads them; the analyses first, then I-34, I-36 and I-28 built while the owner reads, then stop
- **Own analysis:** the second: the stop holds only the fixes of I-35 and I-33, and the three others need neither of them, so the owner's reading costs no idle time. **Choice:** the second · **Decided by:** orchestrator, D1

### 2026-12-12 00:45 — decision D0: one worker on Opus 5.5 for the whole step
- **Why:** the step starts with the two C3 analyses; the C1 and C2 issues keep its model to stay warm, rather than a second cold worker. The model of `dispatch`'s start was malformed (the column's two models joined), so the start names Opus 5.5 itself. **Decided by:** orchestrator, D0

### 2026-12-12 00:45 — step 1 started
- **Executor:** session · **Worker:** local_4aa4f6a2 · **Account:** 1 · **Model:** Opus 5.5 · **Permissions:** auto · **Estimate:** 13 SP, 3.3% of the weekly window (23.4% of the 5-hour) · cold start
- **Usage before:** 5-hour 19% (resets 2026-12-12T01:39:59Z) · weekly 45% (resets 2026-12-15T06:59:59Z)
