[← Development plan](../../README.md)

# Phase 6 — Deployment and the first version in use (26 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

news-bot runs on the Oracle Cloud Always Free VM against the hosted MongoDB, publishing to Telegram, with the guides the owner needs to set it up and keep it running, all within free tiers ([versions of the product](../../../product/README.md#versions-of-the-product), [stack §1](../../../engineering/stack.md#1-tech-stack-and-test-tooling)).

**Execution order:** 6.1, 6.3, 6.5, 6.6, 6.2a, 6.2, 6.7, 6.8, 6.4 — the tasks added on 2026-12-03 come before the acceptance run that checks them; 6.6 needs nothing and goes first; the VM is provisioned by an agent (6.2a) before 6.2's reboot check, which the stop and start (6.7) and the deployment (6.8) need.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [6.1](./6.1.md) | Build the container image of the process and check it in CI | C2 | 2 | ✅ |
| [6.2](./6.2.md) | Deploy to the Oracle Cloud Always Free VM: provisioning guide, environment file, restart policy and updates | C2 | 3 | 🟡 |
| [6.2a](./6.2a.md) | Provision the VM by an agent through the OCI CLI, after a one-time setup by the owner | C2 | 3 | ⬜ |
| [6.3](./6.3.md) | Write the setup guide of the bots, the channels, the admin chat and the owner-edited files | C1 | 2 | ✅ |
| [6.4](./6.4.md) | Run the acceptance of the first version on a test channel and measure the use of the free tiers | C2 | 3 | ⬜ |
| [6.5](./6.5.md) | Pause and resume the scheduled search runs, and start one now, from the admin bot | C2 | 3 | ✅ |
| [6.6](./6.6.md) | Keep one environment file per environment: `.env.development` on the owner's machine, `.env.production` for the hosted process | C1 | 2 | ✅ |
| [6.7](./6.7.md) | Stop and start the hosted process from GitHub, with a hold that a deployment respects | C2 | 3 | ⬜ |
| [6.8](./6.8.md) | Deploy every push to `main` to the VM: continuous delivery from the GitHub environment `production` | C3 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The process runs on the VM and survives a restart of the VM; an acceptance run on a test channel shows two scheduled digests, a take-down and a deletion after a shortened retention period; the measured use of Tavily and Gemini per day is within their free tiers, recorded in the task log of 6.4.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
