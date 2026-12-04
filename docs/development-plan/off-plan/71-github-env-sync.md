# Copy an environment file into a GitHub environment

**What changed:** `deploy/sync-github-env.mjs` copies the values of `.env.<environment>` (`.env.production`) into the GitHub environment named as its argument: tokens,
keys and connection strings as secrets, the rest as variables, each value on the GitHub CLI's standard input, printing names only. Tests run by
`npm run test:deploy` (part of the root `npm test`); the deployment guide, step 5, describes it.

**Why and who asked:** the owner asked for a way to keep the values of the environment file in GitHub, for a deployment job to write the file on
the VM, without an agent reading `.env`. No task covers it: the deployment job itself is not planned yet.

**What it leaves to do:** the owner runs the sync and restricts the environment to `main`; CI does not run `test:deploy` (its test job runs
`packages/bot` only); a deployment job that reads the environment is to be planned (continuous delivery on a push to `main`).
