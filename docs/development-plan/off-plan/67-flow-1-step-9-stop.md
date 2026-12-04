# Record step 9 of flow 1, which waits for the owner

**What changed:** the flow file marks step 9 ⏸, and the flow's log records its worker (6.1, 6.3 and 6.2's guide) and the stop for the
owner with the digest of the decisions made alone.

**Why and who asked:** the flow file stops step 9 for the owner's work on the VM (6.2 and 6.4); the owner asked to run flow 1.

**What it leaves to do:** the owner deploys by `docs/operations/deployment.md` and runs the acceptance (6.4); then phase 6 is closed and
step 10 cuts `0.1.0`.
