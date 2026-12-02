# news-bot


## Working on this repository

- The rules for agents and people: [AGENTS.md](./AGENTS.md).
- Every value of the harness: the [project profile](./docs/profile.md), generated from `harness-profile.json`.
- The development plan: the [plan index](./docs/development-plan/README.md).
- The harness is a copy of the framework in `harness/`, recorded in `harness.lock.json`. `npm run docs:check` runs every check of the
  framework, and `npm run harness -- sync --local` regenerates the managed files after a change of the profile file.
