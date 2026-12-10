[← Development plan](../../README.md)

# Phase 14 — Website: the landing page, the organization's page, testimonials, documentation, legal pages, the maintenance mode, payment stubs, "Support us", and every page checked on a phone (19 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The public face of the service, in Ukrainian and English: what the landing page says is Q17, the organization's page Q18, the legal pages Q22,
the donation service Q23 and the maintenance mode Q24. Payments come in `0.3.0` (phase 17), so the plans and the checkout are stub pages here. Release: `0.2.0-dev.5` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [14.1](./14.1.md) | Build the landing page by Q17: its sections, the place of the intro video, links to the documentation and the organization's page, in both languages | C2 | 3 | ⬜ |
| [14.2](./14.2.md) | Build the organization's page by Q18: its goal, names, logos and photos, how news-bot helps it, and the call to its members | C2 | 2 | ⬜ |
| [14.3](./14.3.md) | Show testimonials in a horizontal slider from a static content file, hidden while it is empty | C1 | 1 | ⬜ |
| [14.4](./14.4.md) | Write the documentation pages: how to set up a bot, its criteria, its template and its channels, in both languages, from content files | C2 | 3 | ⬜ |
| [14.5](./14.5.md) | Publish the privacy policy and the terms of use by Q22, linked from every page and accepted at sign-up | C2 | 2 | ⬜ |
| [14.6](./14.6.md) | Turn the maintenance mode on and off from the admin area, with an optional time of completion: every page shows the maintenance page and the API refuses changes, the admin area excepted | C2 | 3 | ⬜ |
| [14.7](./14.7.md) | Add the stub pages of the plans and the checkout: the plans shown, the checkout says that payments come later | C1 | 2 | ⬜ |
| [14.8](./14.8.md) | Add the "Support us" link to the donation service of Q23 in the header, the footer and the landing page | C1 | 1 | ⬜ |
| [14.9](./14.9.md) | Check every page of the site, the cabinet and the admin area at phone width: an end-to-end pass at 375 px and the fixes it finds | C2 | 2 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** Every public page exists in both languages and passes the end-to-end specs at phone and desktop widths; the testimonials slider is hidden while
its content file is empty and shows an entry once added; an admin turns the maintenance mode on with a time of completion, and every page but
the admin area shows it until it is turned off; the privacy policy (and the terms, by Q22) are linked from every page and accepted at sign-up.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
