[← README](../../README.md)

# news-bot — product specification

What news-bot is and does, written as decisions that hold however it is built. This folder is the **product knowledge**: it names no tool, no
plan task and no source path (the documentation check holds that), and it shows no build status. The plan tracks what is built, the engineering
documents say how, and this folder says what and why.

news-bot finds fresh **news** about Ukraine on a **schedule** and selects it by the **search criteria**. Each search run makes one **post**, a
digest in Ukrainian that lists its news grouped by **topic** and is written by a **template**; news-bot publishes it to the **channels** of the
social networks, and deletes it from them once it is older than the **retention period**. An **administrator** reads statistics and takes a
post down through a separate **admin bot**.

This folder is the decided form of the owner's original requirements, which are kept, unchanged and no longer maintained, in the
[archive](./archived/README.md). Where the two differ, this folder holds.

| Document | What it holds |
| -------- | ------------- |
| [News search](./news-search.md) | the search run, its schedule and time window, the search criteria, and how a news item is never taken twice |
| [Publishing](./publishing.md) | the post as a digest by topic, the news limit, its template and language rules, the channels and networks, and the deletion after the retention period |
| [Administration](./administration.md) | the admin bot: statistics, and taking a post down from every network |
| [Glossary](./glossary.md) | one row per concept: the term, its name in code, its aliases, its definition |
| [Open questions](./open-questions.md) | the register of what is undecided; a question is cited as `Q<n>` (its number) where it matters |
| [Backlog](./backlog.md) | ideas and wishes that no plan holds yet |
| [Archive](./archived/README.md) | the owner's original material, kept as it was written: the initial requirement files and the draft of a post |

## Versions of the product

- **First version:** the news search, publishing to Telegram channels only, the deletion after the retention period, and the admin bot. Every
  external service the first version uses must be free of charge.
- **The service for many users** (the owner's [draft](./archived/draft-release-0.2.0-0.4.0.txt) of 2026-12-09): a website in Ukrainian and
  English where a person signs up and runs bots of their own, each with its own criteria, template and channels, within the limits of a plan
  (one bot and five runs in 24 hours, raised for one user by an admin); an admin area whose admins hold roles made of permissions;
  notifications in the website; a maintenance page; legal pages; payments as stub pages, then real subscriptions with a trial and promo codes, a
  support system and a development environment, then a referral program. Open: Q9–Q35.
- **Later versions,** one network at a time: Instagram, Facebook, Threads, X. Video for YouTube and TikTok is in the [backlog](./backlog.md).

## Writing the specification

- **One file per bounded context**, next to this index, with a row for it in the table above. A context is a part of the product that has its own words.
- **Decisions, not status.** Write what the product does. Do not write what is built, planned or finished; a line that cannot be decided yet is a
  question in the register, and the line cites it by its number.
- **One word, one meaning.** A concept is defined once, in the glossary, and every file uses that word. A term set in bold in two files must be in the glossary.
- **Link, do not copy.** A fact has one home; the other files link to it.
