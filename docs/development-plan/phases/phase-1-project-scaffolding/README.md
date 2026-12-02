[← Development plan](../../README.md)

# Phase 1 — Project scaffolding (22 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The workspace of the application, with every quality gate working before any feature exists: TypeScript, lint, the layer boundaries, unit tests with the coverage gate, integration tests against MongoDB in a container, the end-to-end harness with stub servers of the external services, and CI that runs them all. Every later task ships green on this base ([stack §2](../../../engineering/stack.md#2-architecture-and-layering), [stack §4](../../../engineering/stack.md#4-test-tooling)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [1.1](./1.1.md) | Create the `packages/bot` workspace with strict TypeScript and the typecheck script | C1 | 2 | ✅ |
| [1.2](./1.2.md) | Replace the lint placeholder with ESLint and Prettier, with the rules of typed boundaries and no console | C2 | 2 | ✅ |
| [1.3](./1.3.md) | Add Jest with Istanbul coverage and the coverage gate for `packages/bot` | C2 | 2 | ✅ |
| [1.4](./1.4.md) | Lay out the four layers and hold their direction with dependency-cruiser in `check:boundaries` | C2 | 2 | ✅ |
| [1.5](./1.5.md) | Run typecheck, the boundaries and the coverage job of `packages/bot` in CI | C2 | 3 | ✅ |
| [1.6](./1.6.md) | Load the typed configuration from the environment and start a logger in a composition root that stops cleanly | C2 | 3 | ✅ |
| [1.7](./1.7.md) | Run integration tests against MongoDB in a container, one database per test worker | C2 | 3 | ⬜ |
| [1.8](./1.8.md) | Build the end-to-end harness: stub servers of Telegram, Tavily and Gemini, a controllable clock and the `e2e` command | C3 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** `npm ci`, `npm run typecheck`, `npm run lint`, `check:boundaries`, `npm run test:coverage` and `npm run e2e` pass on a clean clone; the `verify` check of a pull request runs them and turns red when a planted failing test or an import against the layers is pushed; the process starts from `.env.example` values against the stubs and stops cleanly on SIGTERM.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
