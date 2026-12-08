[← Development plan](../../README.md)

# Phase 6 — Run the first version and accept it (45 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

news-bot runs against the hosted MongoDB, publishing to Telegram, with the guides the owner needs to set it up, all within free tiers ([versions of the product](../../../product/README.md#versions-of-the-product), [stack §1](../../../engineering/stack.md#1-tech-stack-and-test-tooling)). The hosting on the Oracle Cloud VM moved to [phase 7](../phase-7-hosting/README.md) on 2026-12-03 (the owner's decision D3); the same day the owner moved the acceptance run (6.4) from their machine to the bot hosted on the VM (D2), so 6.4 needs 6.2 of phase 7.

**Execution order:** 6.1, 6.3, 6.5, 6.6, 6.2a, 6.9, 6.10, 6.11, 6.12, 6.16, 6.13, 6.14, 6.15, 6.17, 6.4 — 6.6 needs nothing and goes first; the provisioning tooling (6.2a), the change of the schedule's times from the admin bot (6.9) and the post laid out as the owner's draft (6.10, 6.11), all three added 2026-12-03 at the owner's request, are done before the acceptance run (6.4), as is the resend of a post that reached no channel (6.12), added 2026-12-05 at the owner's request after a post of the acceptance run was refused whole, and 6.13 to 6.16, added 2026-12-08 from the owner's findings in the acceptance run on `0.1.0-dev.8`; the owner runs 6.4 last, on the VM's bot (6.2 of phase 7).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [6.1](./6.1.md) | Build the container image of the process and check it in CI | C2 | 2 | ✅ |
| [6.2a](./6.2a.md) | Provision the VM by an agent through the OCI CLI, after a one-time setup by the owner | C2 | 2 | ✅ |
| [6.3](./6.3.md) | Write the setup guide of the bots, the channels, the admin chat and the owner-edited files | C1 | 2 | ✅ |
| [6.4](./6.4.md) | Run the acceptance of the first version on a test channel with the bot hosted on the VM and measure the use of the free tiers | C2 | 3 | ⬜ |
| [6.5](./6.5.md) | Pause and resume the scheduled search runs, and start one now, from the admin bot | C2 | 3 | ✅ |
| [6.6](./6.6.md) | Keep one environment file per environment: `.env.development` on the owner's machine, `.env.production` for the hosted process | C1 | 2 | ✅ |
| [6.9](./6.9.md) | Show and change the times of the search schedule from the admin bot, without a restart | C2 | 3 | ✅ |
| [6.10](./6.10.md) | Lay the Telegram post out as the owner's draft: header with the weekday, a collapsed quote per topic, the source as the link, a blank line between items, a footer | C2 | 3 | ✅ |
| [6.11](./6.11.md) | Let the language model write each item's emoji, a short summary at the top and the highlights of numbers and dates, as in the owner's draft | C3 | 5 | ✅ |
| [6.12](./6.12.md) | Resend from the admin bot a post that reached no channel: `/resend <post id>` | C2 | 3 | ✅ |
| [6.13](./6.13.md) | Show in the post the start of the span its news come from, and the time of publication of each news item | C2 | 3 | ✅ |
| [6.14](./6.14.md) | The footer's spoiler: kind words that the language model writes anew for every post, by the owner's prompt in the template | C3 | 5 | ✅ |
| [6.15](./6.15.md) | Explain the counts of `/breakdown` by a command of the admin bot, and name them so that an administrator understands them | C2 | 2 | ✅ |
| [6.16](./6.16.md) | Tell the admin chat when a scheduled run fails or its post is not published | C2 | 2 | ✅ |
| [6.17](./6.17.md) | Clear a run from the admin bot with everything it left: `/clear <run>` | C3 | 5 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** An acceptance run of the bot hosted on the Oracle Cloud VM, on a test channel, shows two scheduled digests, a take-down and a deletion after a shortened retention period; the measured use of Tavily and Gemini per day is within their free tiers, recorded in the task log of 6.4.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
