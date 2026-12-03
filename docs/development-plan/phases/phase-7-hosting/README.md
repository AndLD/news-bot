[← Development plan](../../README.md)

# Phase 7 — Hosting on the Oracle Cloud Always Free VM (15 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

news-bot runs on the Oracle Cloud Always Free VM against the hosted MongoDB, with the owner's stop and start from GitHub and the deployment of every push to `main`, all within free tiers ([versions of the product](../../../product/README.md#versions-of-the-product), [stack §1](../../../engineering/stack.md#1-tech-stack-and-test-tooling)). It was split off phase 6 on 2026-12-03 (the owner's decision D3) as release `0.2.0`, and folded back into release `0.1.0` on 2026-12-04 (the owner's decision D3): the merge of `0.1.0` into `main` is the first deployment of 6.8. The tasks 6.2, 6.7 and 6.8 keep their ids; 7.1 is the live run of 6.2a.

**Execution order:** 7.1, 7.2, 6.2, 6.7, 6.8 — the provisioning of the VM first, then Podman (7.2), with which 7.1 prepares the VM, then 6.2's reboot check, the stop and start (6.7) and the deployment (6.8), which need them. On 2026-12-03 the owner chose the 1 GB micro shape (`VM.Standard.E2.1.Micro`), since `eu-milan-1` had no Always Free Arm capacity, and Podman as the runtime, with Docker as the alternative (D3, flow 1's log); the phase runs in flow 1 (step 11, before the cut of `0.1.0`).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [7.1](./7.1.md) | Provision and prepare the VM live through the OCI CLI, when Oracle Cloud has Always Free capacity | C2 | 1 | ✅ |
| [6.2](./6.2.md) | Deploy to the Oracle Cloud Always Free VM: provisioning guide, environment file, restart policy and updates | C2 | 3 | ✅ |
| [7.2](./7.2.md) | Run news-bot with Podman on the VM, beside the Docker setup, and make Podman the default | C2 | 3 | ✅ |
| [6.7](./6.7.md) | Stop and start the hosted process from GitHub, with a hold that a deployment respects | C2 | 3 | 🟡 |
| [6.8](./6.8.md) | Deploy every push to `main` to the VM: continuous delivery from the GitHub environment `production` | C3 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The process runs on the VM and survives a restart of the VM; the owner stops and starts it from GitHub, and a deployment respects the stop; a push to `main` deploys the new version to the VM and puts the previous image back when its health check fails.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
