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

### 2026-12-09 — Phase closed
- **Branch:** `docs/finish-phase-8` — done; all tasks merged, 8.8 the last.
- **Exit criteria on the VM:** the run of 2026-12-08 19:00 took news from all three sources (8 published items found by Tavily); the run of 2026-12-09 00:46 has the NBU's rates as the first item of the economy topic, 21 published items of Google News and 47 of the feeds; the owner's `/feeds` lists every feed and the outlets with none, with the reason; a run in which Google News answered 429 went on with the other sources (2026-12-07 10:00; it failed later, at the model).
- **Exit criteria by the e2e specs, green in CI:** `admin-sources` (a source switched off), `admin-breakdown`, `google-news-source` (Google's link under the outlet's name), `admin-outlets` and `outlet-feeds-source`, `fixed-items` (an API that fails, a Saturday without rates), `fixed-items-search`. No weekend has passed on the VM since 8.9.
- **Findings:** Tavily found nothing in the 8 stored runs whose window was 10 hours or less, and 2 to 19 items in each of the 12 longer ones, so with runs every 3 hours it spends 12 searches a run for nothing. Added to the product backlog's item on Tavily's searches.
- **Next step:** flow 1's step 9s, the owner's acceptance.
