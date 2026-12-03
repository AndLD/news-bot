# Extend the local news topic to Ukraine's big cities, and make ESLint ignore `.claude/`

**What changed:** the local topic now covers Kyiv, Kharkiv, Dnipro, Lviv, Odesa, Kryvyi Rih and the other big cities of Ukraine, in the
specification (news search, publishing), `config/topics.json` and `config/search-criteria.json`; the archive of the initial requirements
notes the difference and keeps its files as written. ESLint ignores `.claude/`, as Prettier already did.

**Why and who asked:** the owner, on 2026-12-03: the initial requirement files named only Kyiv, Kharkiv and Kryvyi Rih. ESLint type-checked
the session worktrees under `.claude/worktrees` and ran out of memory before a push.

**What it leaves to do:** nothing; task 6.10 may shorten the topic's name to the owner's draft.
