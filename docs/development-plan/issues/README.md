[← Development plan](../README.md)

# Issue queue

The defects and improvements found in use. They are not a phase: they have no goal, no exit criteria and no end, and their size is not in the totals of the
plan. Each issue is a file of its own here (`I-<n>.md`, from the framework's issue template) with its log beside it (`I-<n>.log.md`), and a branch
`bugfix/I-<n>-<slug>`. This index lists the open and in-progress issues only; an issue that is done moves to the [archive](./archived/README.md)
when `harness plan summary` runs, so an agent that works the queue reads this file and never the archive.

Before adding an issue, look for the same or a close problem in this index and the archive (title and area first, then the files); the same problem is added to
the `Reported:` line of the issue that holds it.

<!-- issue-queue:start -->
| Issue | Title | Area | Agent | SP | Status | Reported |
| ----- | ----- | ---- | ----- | -- | ------ | -------- |
| [I-4](./I-4.md) | `deploy/update.sh` checks out a new version of itself while the shell is still reading it | Unclassified | C1 | 1 | ⬜ | — |
| [I-5](./I-5.md) | Limit the network access of MongoDB Atlas to the VM's reserved IP and the owner's addresses | Unclassified | C1 | 1 | ⬜ | — |
| [I-8](./I-8.md) | `npm run test:manual` fails in a git worktree | Unclassified | C1 | 1 | ⬜ | — |
| [I-20](./I-20.md) | The search of an outlet's RSS feed misses feeds that exist, and takes the Russian one | Unclassified | C2 | 3 | ⬜ | — |
| [I-21](./I-21.md) | Subdomains and mirrors of one outlet take several of the 30 places of the found outlets | Unclassified | C2 | 3 | ⬜ | — |
| [I-23](./I-23.md) | The selection keeps match listings, rankings, promotional and undated advice articles | Unclassified | C2 | 2 | ⬜ | — |
| [I-26](./I-26.md) | A message to the admin chat is lost when one request to Telegram fails on the network | Unclassified | C1 | 1 | ⬜ | — |
| [I-27](./I-27.md) | In an overload every request of a run spends all the tries of the first model again | Unclassified | C2 | 2 | ⬜ | — |
<!-- issue-queue:end -->
