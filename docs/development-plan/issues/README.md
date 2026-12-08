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
| [I-14](./I-14.md) | Every run fails with Gemini's status 400 once about 200 news items are stored: the grouping by event lists every stored id in its answer schema | Unclassified | C3 | 3 | ⬜ | — |
| [I-15](./I-15.md) | A run is lost when Gemini is overloaded for more than a minute (status 503) | Unclassified | C2 | 3 | ⬜ | — |
| [I-16](./I-16.md) | The language check rejects a whole post for a few titles | Unclassified | C2 | 3 | ⬜ | — |
| [I-17](./I-17.md) | Many news items of a long post show "▪️" instead of their own emoji | Unclassified | C2 | 2 | ⬜ | — |
| [I-18](./I-18.md) | Remove the empty lines between the topics and between the news items of a post | Unclassified | C1 | 1 | ⬜ | — |
| [I-19](./I-19.md) | Move IT from the culture and sport topic to the economy topic | Unclassified | C1 | 1 | ⬜ | — |
| [I-20](./I-20.md) | The search of an outlet's RSS feed misses feeds that exist, and takes the Russian one | Unclassified | C2 | 3 | ⬜ | — |
| [I-21](./I-21.md) | Subdomains and mirrors of one outlet take several of the 30 places of the found outlets | Unclassified | C2 | 3 | ⬜ | — |
| [I-22](./I-22.md) | The log lines of the schedule lose their time: the field "time" of the run replaces the time of the line | Unclassified | C1 | 1 | ⬜ | — |
| [I-23](./I-23.md) | The selection keeps match listings, rankings, promotional and undated advice articles | Unclassified | C2 | 2 | ⬜ | — |
| [I-24](./I-24.md) | Six runs a day need about twice Tavily's free searches of a month | Unclassified | C2 | 3 | ⬜ | — |
<!-- issue-queue:end -->
