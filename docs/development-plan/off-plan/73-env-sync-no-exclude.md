# Sync every variable to the GitHub environment

**What changed:** the deployment guide's commands for `deploy/sync-github-env.mjs` no longer exclude the four `*_FILE` variables; the guide
says why they are copied.

**Why and who asked:** the owner asked why they were excluded: the orchestrator had suggested it, but the variables are required and their
paths in `.env.example` are right on the VM, so a deployment job writing the environment file from GitHub would have produced a process that
refuses to start.

**What it leaves to do:** nothing; the owner's `production` environment already holds all 21 values.
