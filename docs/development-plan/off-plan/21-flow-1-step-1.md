# Record step 1 of flow 1

**What changed:** the flow file marks step 1 ✅, and the flow's log records its claim, its three workers (tasks 1.1–1.7, 1.8, 2.1–2.5), their
reports, the decisions of the step and its usage; the flows table is regenerated.

**Why and who asked:** the procedure `run-flow` records each step by one pull request; the owner asked to run flow 1.

**What it leaves to do:** close phases 1 and 2 (`finish-phase`), then step 2, the cut of `0.1.0-dev.1`.
