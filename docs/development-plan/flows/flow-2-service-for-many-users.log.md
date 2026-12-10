[← Flow 2 — The service for many users](./flow-2-service-for-many-users.md)

# Flow 2 — The service for many users — log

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

### 2026-12-10 13:40 — running
- **Orchestrator:** the owner's desktop-app session that planned the flow (PR #188) · **Mode:** brainstorm · **Steps:** 1 only, at the owner's request ("complete step 1 and stop")
- **Usage:** 5-hour 8% (resets 2026-12-10T18:20Z) · weekly 36% (resets 2026-12-15T07:00Z)

### 2026-12-10 13:40 — decision D0: flow 1 counts as finished
- **Options:** treat flow 1 as finished; wait until `flow status 1` shows step 11 ✅
- **Own analysis:** `flow status 2` says flow 2 waits for flow 1, but only because task 7.1 was live work on the VM with no pull request of its own. Flow 1's log closes step 11 as done and stops the flow as finished
- **Choice:** treat flow 1 as finished · **Decided by:** orchestrator

### 2026-12-10 13:40 — decision D2: where the answers of step 1 come from
- **Options:** the owner answers Q9–Q35 and T1–T16 with the orchestrator before the worker starts; the worker drafts the specification and the records from the suggestions of the registers, as `proposed`, for the owner to correct
- **Own analysis:** the owner answers first. Every task of phase 9 is accepted by the owner, and a draft that answers these questions for them would mostly be rework
- **Choice:** the owner answers first · **Decided by:** owner (2026-12-10)

### 2026-12-10 13:40 — stop: waits for the owner
- **Digest:** done: PR #188 merged at the owner's request, the flow claimed, the gate GO for step 1 (5-hour 8% + 54%, weekly 36% + 7.6%); decided alone: no D2–D4 decision; usage 5-hour 8%, weekly 36%; next: the owner answers the open questions in this session, then step 1 is dispatched (`harness flow dispatch 2 1`) with the answers in its prompt

### 2026-12-10 16:30 — decision D2: the tasks take the owner's answers to the engineering questions
- **Options:** write the answers into the tasks now; leave them to the design records of step 1
- **Own analysis:** now, at the owner's request ("record the risks and solutions to relevant tasks"), so that the records of step 1 and the tasks agree
- **Choice:** the rules of T2 into 9.2, 10.4, 11.1, 11.3 and 11.6; the `JobQueue` port and the schedules in the store (T7) into 10.5 and 11.3; the hybrid encryption of the secrets (T13) into 11.2, 3 to 5 SP; the `FileStorage` port (T16) into 12.3; sign-in with Google with linked accounts (T12) as the new task 12.12, 3 SP, in step 6 (19 to 22 SP); step 4 34 to 36 SP · **Decided by:** owner
