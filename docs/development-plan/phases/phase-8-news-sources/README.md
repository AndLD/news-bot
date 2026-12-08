[← Development plan](../../README.md)

# Phase 8 — News sources: several sources at once, Google News, outlets' RSS feeds, the outlets found by the runs, and fixed items filled by an API or a search (33 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The acceptance run 6.4 found that Tavily alone gives a thin digest: about 3 results a short query from Ukrainian outlets, and two topics of eight
([I-9](../../issues/archived/I-9.md)). Google News' RSS feed of the Ukrainian edition gave 27 to 62 items a query from dozens of Ukrainian outlets the same
day. This phase makes the search use every source the owner enables, each tagged on what it found: Tavily, Google News RSS, the outlets' own RSS
feeds, and the outlets the runs find, accepted by default and switched off by the owner from the admin bot. It changes
[design record 0001](../../cross-cutting/decisions/0001-search-selection-and-budget.md), which named Tavily as the source. The owner's decisions of
2026-12-04 (flow 1's log): all of it before `0.1.0`, in `0.1.0-dev.5` (8.1) and `0.1.0-dev.6` (8.2 to 8.7). The owner added the fixed items
of a topic the same day (8.6): a placeholder filled by a third-party API that the owner describes in the JSON, run by one generic runner, so a new
one needs no code; the NBU's exchange rates first; and a fixed item filled from a search (8.7), for data that no API gives.
On 2026-12-04 the owner dropped 8.4, the Google News links resolved to the article's address, from the phase and from `0.1.0` (flow 1's log,
decision D3): Google's links stay as 8.2 publishes them, and the resolving waits in the [product backlog](../../../product/backlog.md).

**Execution order:** 8.1 (with I-11 before it and I-9 after it, in flow 1's step 9a), then 8.2, 8.3, 8.5, 8.6, 8.7, 8.9, 8.8 — every source plugs into 8.1's
sources; 8.5 ranks the outlets from the records of I-11 and feeds 8.3 and Tavily; 8.6 reports its failures as 8.1's sources do, and 8.7 fills a fixed item through 8.1's sources; 8.8 and 8.9 were added
on 2026-12-08 from the owner's findings in the acceptance run, and 8.8 needs the fixes of the found feeds and outlets (I-20, I-21).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [8.1](./8.1.md) | Search every enabled source in each run, switched on and off in `sources.json` and from the admin bot, and tag each item with the sources that found it | C3 | 5 | ✅ |
| [8.2](./8.2.md) | Search Google News' RSS feed of the Ukrainian edition as a source, and publish its items with Google's link under the outlet's name | C3 | 5 | ✅ |
| [8.3](./8.3.md) | Read the outlets' own RSS feeds as a source, keeping the items of the run's window that match a topic's words | C2 | 3 | ✅ |
| [8.5](./8.5.md) | Find the outlets of the news the runs keep, use them by default for Tavily and the RSS feeds, and let the owner switch one off from the admin bot | C2 | 5 | ✅ |
| [8.6](./8.6.md) | Fixed items of a topic, each filled by a third-party API described in the owner-edited JSON and run by one generic runner; the NBU's exchange rates first | C3 | 5 | ✅ |
| [8.7](./8.7.md) | Fill a fixed item from a search too: its own query, the fields the model reads from the best result, and their checks, in the owner-edited JSON | C2 | 3 | ✅ |
| [8.8](./8.8.md) | Search the RSS feeds of all outlets in one place, on request and every week, and add more feeds | C2 | 5 | ⬜ |
| [8.9](./8.9.md) | Fill a fixed item only on the days of the week its setting names; the NBU's rates from Monday to Friday | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A `/run` on the VM with Tavily, Google News RSS and the outlets' RSS feeds enabled takes news from all three, and `/breakdown`
shows what each source found, by topic; switching a source off from the admin bot leaves it out of the next run, and a source that fails does not
fail the run; a post links each item to its outlet's name, with Google's link where the item came from Google News; the outlets found by the
runs are listed by `/outlets`, used by Tavily and by the RSS feeds, and one switched off by `/outlet off` is no longer used; the economy topic starts with the day's official NBU rates of the dollar and the euro,
and a post whose API fails goes out without that line; a fixed item filled from a search shows checked values linked to their article;
`/feeds` lists every feed the runs read and the outlets with none, with the reason, and a post of a Saturday or a Sunday has no line of the NBU's rates.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
