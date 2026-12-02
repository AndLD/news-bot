# news-bot

## Running the process

The process is the workspace `packages/bot` (Node.js 22). It reads its configuration from the environment: every variable, its example value
and its default are in [`.env.example`](./.env.example). Copy it to `.env`, which Git ignores, and fill in the real values; a missing or invalid
variable stops the start with an error that names the variable, never its value.

```bash
npm ci && npm run build
node --env-file=.env packages/bot/dist/main.js
```

The process stops cleanly on SIGTERM or SIGINT. It logs JSON lines to standard output and never logs a token, a key or a connection string.

## Working on this repository

- The rules for agents and people: [AGENTS.md](./AGENTS.md).
- Every value of the harness: the [project profile](./docs/profile.md), generated from `harness-profile.json`.
- The development plan: the [plan index](./docs/development-plan/README.md).
- The harness is a copy of the framework in `harness/`, recorded in `harness.lock.json`. `npm run docs:check` runs every check of the
  framework, and `npm run harness -- sync --local` regenerates the managed files after a change of the profile file.
