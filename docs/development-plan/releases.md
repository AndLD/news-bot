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
| `0.1.0` | ⬜ | Phase 6 | the owner, who runs it on the Oracle Cloud Always Free VM | the first version of the product, deployed and accepted; with the admin bot's pause, resume and run now of the search runs (6.5), an environment file per environment (6.6) the provisioning of the VM by an agent (6.2a), the stop and start of the hosted process from GitHub (6.7) and the deployment of every push to `main` (6.8), added 2026-12-03; 2026-12-02 |

## Not scheduled

- none: every task of the plan is in a release.
