// Checks of the CI definitions that reach the VM: third-party actions pinned to a full commit, and the hosted-process workflow started by hand
// only, in the environment production, reading no secret but its own. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { WORKFLOW_SECRETS } from './sync-github-env.mjs'

const WORKFLOWS = fileURLToPath(new URL('../.github/workflows/', import.meta.url))
const read = (name) => readFileSync(`${WORKFLOWS}${name}`, 'utf8')

describe('the workflows', () => {
  it('pin every action to a full commit, with the version in a comment', () => {
    for (const name of readdirSync(WORKFLOWS).filter((file) => /\.ya?ml$/.test(file))) {
      for (const [line] of read(name).matchAll(/^\s*(?:- )?uses:.*$/gm)) {
        assert.match(line, /uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${name}: ${line.trim()}`)
      }
    }
  })
})

describe('hosted-process.yml', () => {
  const workflow = read('hosted-process.yml')

  it('is started by hand only, with the action stop, start or status', () => {
    const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:'))
    assert.deepEqual(
      [...triggers.matchAll(/^ {2}(\w+):/gm)].map(([, trigger]) => trigger),
      ['workflow_dispatch']
    )
    assert.match(workflow, /options: \[status, stop, start\]/)
  })

  it('runs in the environment production with read-only rights', () => {
    assert.match(workflow, /^ {4}environment: production$/m)
    assert.match(workflow, /^permissions:\n {2}contents: read\n/m)
    assert.doesNotMatch(workflow, /secrets: inherit|GITHUB_TOKEN|github\.token/)
  })

  it('reads only the SSH secrets of its environment, which the environment sync keeps', () => {
    const used = new Set([...workflow.matchAll(/secrets\.(\w+)/g)].map(([, name]) => name))
    assert.deepEqual([...used].sort(), [...WORKFLOW_SECRETS].sort())
  })

  it('checks the host key and runs deploy/hold.sh with the action', () => {
    assert.match(workflow, /StrictHostKeyChecking=yes/)
    assert.match(workflow, /UserKnownHostsFile="\$dir\/known_hosts"/)
    assert.match(workflow, /sh -s -- "\$ACTION" < deploy\/hold\.sh/)
    assert.match(workflow, /ACTION: \$\{\{ inputs\.action \}\}/)
  })
})
