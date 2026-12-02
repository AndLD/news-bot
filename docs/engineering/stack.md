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
| Store (news items, posts, their ids on each network, runs) | MongoDB, hosted remotely | the connection string comes from the environment |
| Publishing and the admin bot | Telegram Bot API | two bots: the publisher and the admin bot. Telegram caps a text message at 4096 characters and a media caption at 1024, so a digest of up to 30 news items is split into several messages between items (the media goes first or with the first part), and every message id is stored. To delete a channel post older than 48 hours, the publisher must be a channel admin with the right to delete messages |

The search criteria, the template, the schedule, the channels and the retention period are files or environment values, never constants in code.


## 2. Architecture and layering

The packages, their layers and the direction of their imports.

## 3. Conventions

Naming, errors, logging, and the typed constants that replace magic strings.

## 4. Test tooling

The test runner, the coverage tool and the fixtures of each package.

## 5. Definition of done: stack items

The checks of the stack that [method §4](../../harness/core/method/method.md#4-definition-of-done) adds to the definition of done.

## 6. Agent runtime

The agent-runtime adapters of the profile: claude-code (Claude Code: CLAUDE.md that imports the entry file, hooks in .claude/settings.json, Read deny rules, skills in .claude/skills). The repository host: github (GitHub: repository rulesets for the protected branches, GitHub Actions workflows, pull requests with the gh command line).
