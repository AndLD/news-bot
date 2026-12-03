[← Development plan index](./README.md)

# Releases of news-bot

The order of the releases and of the tasks in each. The tools read it to choose the next task and to check the plan; the plan index links to it and shows the
current release in a block that `harness plan summary` writes.

**Status:** ⬜ planned · 🟡 developing · 🏷 a development version cut (`dev.N`) · ✅ released · ⏭ skipped on purpose (a release the project does not take; it is never the next one).

| Release | Status | Tasks, in order | Consumers | Notes |
| ------- | ------ | --------------- | --------- | ----- |
| `0.1.0-dev.1` | 🏷 | Phase 1, Phase 2 | none: a checkpoint of the development | the quality gates, the domain and the store; 2026-12-02 |
| `0.1.0-dev.2` | 🏷 | Phase 3 | none: a checkpoint of the development | the news search runs on the schedule; 2026-12-02 |
| `0.1.0-dev.3` | 🏷 | Phase 4 | none: a checkpoint of the development | posts are published to Telegram; 2026-12-02 |
| `0.1.0-dev.4` | 🏷 | Phase 5 | none: a checkpoint of the development | the retention and the admin bot; 2026-12-02 |
| `0.1.0` | ⬜ | Phase 6 | the owner, who runs it on the Oracle Cloud VM (from `develop` until `0.2.0` deploys `main`) | the first version of the product, accepted on a test channel with the bot hosted on the VM (the owner's decision D2 of 2026-12-03; it was a local run); with the admin bot's pause, resume and run now of the search runs (6.5) and its change of the schedule's times (6.9), and the post laid out as the owner's draft (6.10, 6.11), added 2026-12-03, an environment file per environment (6.6) and the tooling to provision the VM by an agent (6.2a), added 2026-12-03; the hosting moved to `0.2.0` on 2026-12-03 (the owner's decision D3: no Always Free capacity in the home region); 2026-12-02 |
| `0.2.0` | ⬜ | Phase 7 | the owner, who runs it on the Oracle Cloud Always Free VM | the hosting on the Oracle Cloud Always Free VM, the stop and start from GitHub and the deployment of every push to `main` (7.1, 7.2, 6.2, 6.7, 6.8); added 2026-12-03; the 1 GB micro VM and Podman as the runtime, Docker the alternative (7.2), added the same day (the owner's decision D3), in flow 1 |

## Not scheduled

- none: every task of the plan is in a release.
