[← README](../../README.md)

# Releasing

How a version of news-bot is cut. The rules are the Git rules of the [entry file](../../AGENTS.md) (release and hotfix
branches, merge commits, the owner's approval of each merge, or that of a flow the owner started at the level its settings give the cut); this guide is the order of the steps.

1. Branch `release/<x.y.z>` from the integration branch (a hotfix: `hotfix/<x.y.z>` from the production branch).
2. Run `harness release --dry-run`, then `harness release`: it sets the version of the version files and moves the changelog fragments into
   the [changelog](../../CHANGELOG.md) under the version.
3. Run `npm run docs:check`, `npm run lint` and `npm run test:coverage`, commit, and open the pull request into the production
   branch; after it is merged, merge the production branch back into the integration branch by a second pull request.
4. Tag the merge commit on the production branch `v<x.y.z>`; the host's release workflow publishes the changelog section of the version.
5. The merge into the production branch (`main`) starts the workflow **Deploy**, which deploys the version to the VM
   ([deployment guide, section 7](./deployment.md#7-updating)); check that its run ends **Deployed** (or **Held**, when the hold is on). A
   version that needs a new variable has it in the GitHub environment `production` before the merge.
