[← Phase 8 — News sources](./README.md)

# Phase 8 — News sources — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-04 — the phase is planned
- **Branch:** `docs/plan-phase-8-news-sources` — done
- **Decisions / deviations from the plan:** the owner's decisions of 2026-12-04, in flow 1's log: several sources, each switched on or off, all used in every run; Google News RSS with Google's links published as they are (an item's link text is its outlet's domain), resolving them to the article's address optional and off by default; items tagged with the sources that found them (`foundBy`, since `source` is the outlet); the outlets the runs find accepted by default, switched off by the owner. Measured on the VM the same day: Tavily, a short query, 1 to 3 results; Google News RSS (`hl=uk&gl=UA`), 27 to 62 items a query; a Google link opened the article on the owner's phone.
- **Next step:** 8.1, in flow 1's step 9a after I-11.

### 2026-12-05 — 8.4 dropped to the product backlog
- **Branch:** `docs/drop-8-4-to-backlog` — done
- **Decisions / deviations from the plan:** the owner's decision D3 of 2026-12-04 (flow 1's log): 8.4, the Google News links resolved to the article's address and each kept item's description, leaves the phase and `0.1.0` for the [product backlog](../../../product/backlog.md); Google's links stay as 8.2 publishes them. Its worker found that the address comes only from Google's undocumented internal endpoint `batchexecute`, which the runtime refused to probe (its log is on the branch of draft pull request #125). The task file is removed, since the plan's tools know no dropped status; the id 8.4 is not reused, and the backlog entry names it. The phase is 26 SP.
- **Next step:** 8.3, 8.5, 8.6 and 8.7, in flow 1's step 9c.
