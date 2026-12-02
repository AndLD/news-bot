# news-bot

## Running the process

The process is the workspace `packages/bot` (Node.js 22). It reads its configuration from the environment: every variable, its example value
and its default are in [`.env.example`](.env.example). Copy it to `.env`, which Git ignores, and fill in the real values; a missing or invalid
variable stops the start with an error that names the variable, never its value.

```bash
npm ci && npm run build
node --env-file=.env packages/bot/dist/main.js
```

The process stops cleanly on SIGTERM or SIGINT. It logs JSON lines to standard output and never logs a token, a key or a connection string.

## The files the owner edits

Four JSON files, read at the start; the variables `SEARCH_CRITERIA_FILE`, `TOPICS_FILE`, `POST_TEMPLATE_FILE` and `LANGUAGE_RULES_FILE` give their paths, and
a relative path is read from the folder `packages/bot`. The first version's files are in [`packages/bot/config/`](./packages/bot/config).
An invalid file stops the start with an error that names the file and the field. A change takes effect at the next start.

- **Topic list** (`topics.json`): `topics`, in the order a post shows them, each with an `id` (lower-case letters, digits and hyphens),
  the `name` a post shows and, for a topic a post shows in parts, its `parts` (each an `id` and a `name`).
- **Search criteria** (`search-criteria.json`): the geographic `scope`; `include`, the words of each topic of the list (`topicId`, and
  `partId` for each part of a topic in parts), every topic and part once; `exclude`, groups of words (`group`, `words`) that exclude an
  item about them, judged by meaning.
- **Template** (`post-template.json`): the lines `header`, `topic`, `topicPart`, `item` and the optional `footer`, each a `text` and a
  `style` (`plain`, `bold` or `italic`). A text may hold placeholders: `{date}` in the header and the footer, `{name}` in a topic and a
  part, `{title}`, `{source}` and `{summary}` in an item; the item's `linked` (`title` or `source`) makes that placeholder the link to
  the news. The optional `media` (`kind` `photo` or `video`, and an `https` `url`) is sent before the text of every post.
- **Language rules** (`language-rules.json`): `nonUkrainianLetters`, the letters a Ukrainian post must not hold (each one letter), and the
  optional `notes`, sentences added to the instruction of the model that checks the post's language.

## Working on this repository

- The rules for agents and people: [AGENTS.md](./AGENTS.md).
- Every value of the harness: the [project profile](./docs/profile.md), generated from `harness-profile.json`.
- The development plan: the [plan index](./docs/development-plan/README.md).
- The harness is a copy of the framework in `harness/`, recorded in `harness.lock.json`. `npm run docs:check` runs every check of the
  framework, and `npm run harness -- sync --local` regenerates the managed files after a change of the profile file.
