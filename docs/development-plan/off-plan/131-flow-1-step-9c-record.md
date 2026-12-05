# Record flow 1's step 9c (8.2, 8.3, 8.5, 8.6, 8.7)

**What changed:** the flow file marks step 9c ✅ and its log records the 8.3/8.5 and 8.6/8.7 workers, their decisions, the usage samples and the stop
while step 9d waited for the owner to start its session.

**Why and who asked:** the procedure `run-flow` records each step by one pull request (`commits: per-step`); its `Plan:` line, in the pull request's body,
was dropped by the squash of its single commit, so this fragment records it.

**What it leaves to do:** nothing; the record of step 9d puts its `Plan:` line in its commit message.
