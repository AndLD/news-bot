[← README](../../README.md)

# Stack

The tools of this project and how its code is laid out. The adapters of the framework fill the roles of the method; this file says what the
project adds to them. Keep each section short, and link the documents that hold the details.

## 1. Tech stack and test tooling

The stack adapters of the profile: node-ts (TypeScript on Node: npm workspaces, Jest with Istanbul coverage, ESLint, Prettier, tsc, Cypress).

The project adds these services, chosen so that the first version costs nothing to run
([product versions](../product/README.md#versions-of-the-product)):

| Need | Service | Notes |
| ---- | ------- | ----- |
| Web search for news | Tavily Search API | free tier; the search run's time window maps to its date filters |
| Language model (selection, writing the post in Ukrainian, spelling) | Google Gemini API | a model of the free tier; the model name is configuration, not code |
| Store (news items, posts, their ids on each network, runs) | MongoDB, hosted remotely | the connection string comes from the environment; a replica set, as Atlas is, because clearing a run is a transaction |
| Publishing and the admin bot | Telegram Bot API | two bots: the publisher and the admin bot. The media of a post is its own message (a photo or a video with no caption) sent before the digest text, because Telegram caps a caption at 1024 characters; the text message holds up to 4096, enough for a usual digest of 30 short lines, and a longer one is split between items. Every message id is stored. To delete a channel post older than 48 hours, the publisher must be a channel admin with the right to delete messages |
| Hosting | Oracle Cloud Always Free VM | one always-on process in a container run by rootless Podman, Docker the alternative ([deployment guide](../operations/deployment.md)) (the schedule, the retention job and the admin bot); the bots use long polling, so no public address is needed |
| Hosting of the service | per environment an Ampere VM of Oracle's free tier with Caddy (Let's Encrypt), the web app, the API, the runner and Redis 8 under rootless Podman (Docker the alternative), two AMD micro VMs per environment as the fallback; files in Oracle's Object Storage; the cloud resources by Terraform ([record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md)) |

The search criteria, the template, the schedule, the channels and the retention period are files or environment values, never constants in code.

The environments are `development` (the process on the owner's machine) and `production` (the process on the VM). Each keeps its values in
the git-ignored file `.env.<environment>` at the root: `.env.development` is read by `npm run start:development`, `.env.production` is copied to
the VM and into the GitHub environment `production` ([deployment guide](../operations/deployment.md#5-the-environment-file)); they replace the
old `.env`. `.env.example` stays the one list of the names. The two share the Telegram bots for now, so only one runs at a time; each has its own
database (`news-bot` and `news-bot_prod`).

Libraries of the application (each behind a port of the application layer, so it can be replaced):

| Need | Library |
| ---- | ------- |
| Telegram Bot API, both bots | grammY; its `apiRoot` points the tests at a stub server |
| Store | the official MongoDB driver |
| Language model | the Google Gen AI SDK, with structured (JSON) output |
| Validation of the environment, the owner-edited files and every answer of an external service | zod |
| Schedule | croner, with the time zone `Europe/Kyiv` |
| Logger | pino (structured JSON lines to standard output) |

## 2. Architecture and layering

One npm workspace, `packages/bot`: one process that runs the search runs on the schedule, publishes their posts, deletes expired posts and
answers the admin bot. Its source is in four layers, and an import goes only downward in this list; the project's `check:boundaries` command
(dependency-cruiser) holds the direction.

| Layer | Folder | Holds | May import |
| ----- | ------ | ----- | ---------- |
| Interfaces | `src/interfaces/` | the admin bot's command handlers and the scheduled jobs: they turn an update or a tick into a call of a use case | application, domain |
| Infrastructure | `src/infrastructure/` | the adapters of the ports: Tavily, Gemini, MongoDB repositories, the Telegram publisher, the file loaders of the owner-edited files, the configuration, the logger | application, domain |
| Application | `src/application/` | the use cases (search run, compose and publish a post, delete a post, statistics) and the ports they call (`NewsSearcher`, `LanguageModel`, `Publisher`, the repositories, `Clock`) | domain |
| Domain | `src/domain/` | the entities and the pure rules: the time window, the topic grouping, the news limit, the message split, the retention due date, the typed constants | nothing of the project |

`src/main.ts` is the composition root: it reads the configuration, builds the adapters, injects them into the use cases and starts the jobs and
the admin bot; it is the only file that knows every layer. Interfaces and infrastructure never import each other.

## 3. Conventions

- **Naming.** The code names of the [glossary](../product/glossary.md) (`NewsItem`, `Post`, `SearchRun`, `postId`, …); files in kebab case,
  one exported concept per file; a port is an interface named for its role (`NewsSearcher`), its adapter after the service (`TavilyNewsSearcher`).
- **Typed constants.** Every state and kind is a `const` object with its union type (`PostState.Published`, `RunOutcome.Failed`); no string
  literal decides a branch. The topics come from the owner's topic file, so they are data, not constants.
- **Boundaries are validated.** The environment, the owner-edited files and every answer of Tavily, Gemini and Telegram are parsed by a zod
  schema at the adapter; the layers inside receive typed values only. Exported functions declare their return types.
- **Errors.** An adapter turns a failure of its service into a typed error of the application (`SearchFailed`, `PublishFailed`, with the
  cause); a use case records it on the search run or the post and never throws past the job that called it, so one failed run never stops the
  process. Retries with backoff are the adapter's, for transient failures only: a timeout, a rate limit and a transient error of the server
  (HTTP 408, 429, 500, 502, 503, 504; `isTransientStatus`); any other failure fails at once.
- **Logging.** The pino logger, injected; every line carries the run id or the post id it concerns. Never log a token, a key or a connection
  string; the logger also cleans every line, and the stored errors and the admin chat's messages pass the same cleaning (`domain/secrets.ts`).
  No `console` in committed code.
- **Time.** All times are stored in UTC; the schedule is read in Kyiv time. Code reads the time from the injected `Clock`, never from `Date.now()`.
- **Text of the bots.** Every string a person reads (a post's fixed words, every reply of the admin bot) is Ukrainian and lives in one
  module of strings, not inline in the handlers.

## 4. Test tooling

| Kind | Runner | Where | What it uses |
| ---- | ------ | ----- | ------------ |
| Unit | Jest (ts-jest), with Istanbul coverage | `packages/bot/test/unit/` | hand-written fakes of the ports and a fixed `Clock`; no I/O |
| Integration | Jest | `packages/bot/test/integration/` | MongoDB of the production version in a container (Testcontainers), a replica set of one member, one database per test worker, emptied between tests; the adapters of Tavily, Gemini and Telegram against local stub HTTP servers that replay recorded answers |
| End-to-end | Jest, the project's `e2e` command | packages/bot/test/e2e/ | the built process started as in production, against the MongoDB container and stub servers of the Telegram Bot API, Tavily and Gemini, with a seeded clock; a spec drives the admin bot by sending updates and reads what the stub Telegram received |

The node-ts adapter's end-to-end runner is Cypress, which drives a browser; news-bot has no web page, so its end-to-end specs run in Jest
against the stub servers. The flows and the task that owns each spec are the [end-to-end coverage matrix](./e2e-matrix.md); how a spec
starts the process, drives the stubs and moves its clock (a preload that replaces `Date` in the process, so the process itself is unchanged) is
in the [README of the specs](../../packages/bot/test/e2e/README.md).

Manual tests (`packages/bot/test/manual/`, the `test:manual` command) call the real services with the owner's keys; no CI job and no coverage
runs them. The labelled fixture of the selection (task 3.4) is one. The script loads the git-ignored `.env.manual` at the root (only `GEMINI_API_KEY` and
`TAVILY_API_KEY`) with `--env-file-if-exists`, so a suite without its key is skipped; `.worktreeinclude` lists the file so that the runtime copies it into
its worktrees (a worktree made by `git worktree add` needs the copy by hand). Agents never read it (the `Read` denial of `.env` files stays); a worker runs
`test:manual` only when its task says so.

The coverage gate applies to `packages/bot`; the exclusions (`src/main.ts`, type-only files) are listed with their reason in its Jest
configuration. The fixtures of the external services are recorded answers, committed under `test/fixtures/`, with no key or token in them.

## 5. Definition of done: stack items

- `npm run typecheck`, `npm run lint` and the project's `check:boundaries` pass.
- `npm run test:coverage` holds the coverage gate, with the integration tests run against the MongoDB container.
- A change of a user flow updates its end-to-end spec and the end-to-end coverage matrix, and `npm run e2e` passes.
- A new environment value is in `.env.example` with an example value and in the configuration schema; a new owner-edited setting is
  described in the [README](../../README.md).
- A new collection says in `RUN_ID_FIELD` (`src/infrastructure/mongodb/collection-name.ts`) where its documents hold the id of a search run, if they do: `/clear` deletes by it.
- A change of the store's shape that existing data must follow comes with an idempotent migration script run at start-up.

## 6. Agent runtime

The agent-runtime adapters of the profile: claude-code (Claude Code: CLAUDE.md that imports the entry file, hooks in .claude/settings.json, Read deny rules, skills in .claude/skills). The repository host: github (GitHub: repository rulesets for the protected branches, GitHub Actions workflows, pull requests with the gh command line).
