# Close phases 1 and 2

**What changed:** phases 1 and 2 are ✅ Done in their indexes and in the plan summary, and each phase's `log.md` records its exit criteria as checked on
a clean `develop` (all hold). The pull request's body had `Plan: 1` and `Plan: 2`, but the squash commit takes the commit messages, which had none; this
record stands for them.

**Why and who asked:** the procedure `finish-phase`, run by the worker of step 2 of flow 1 as the closing of step 1; the owner asked to run flow 1.

**What it leaves to do:** step 2 of flow 1, the cut of `0.1.0-dev.1`.
