// Tests of deploy/provision-oci.mjs and deploy/prepare-vm.sh with a stubbed `oci` and a stubbed `ssh`: no call leaves the machine. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ProvisionError, checkShape, parseArguments, provision } from './provision-oci.mjs'

const BASE = {
  apply: false,
  name: 'news-bot',
  compartmentId: 'ocid1.compartment.x',
  sshPublicKey: '/k.pub',
  shape: 'VM.Standard.A1.Flex',
  ocpus: 1,
  memoryGb: 6
}
const ok = (data) => ({ status: 0, stdout: JSON.stringify({ data }), stderr: '' })
const MUTATING = /\b(create|update|launch)\b/

/** A fake OCI CLI over a state of existing resources by command ("network vcn"), recording every call. `launchAnswers` answers each launch in turn. */
function fakeOci(existing = {}, launchAnswers = []) {
  const calls = []
  const launches = [...launchAnswers]
  const oci = (args) => {
    calls.push(args)
    const key = args.slice(0, 3).join(' ')
    const verb = args[2] === 'list-vnics' ? 'list-vnics' : args[args.length > 2 ? 2 : 0]
    if (verb === 'launch') {
      return launches.shift() ?? ok({ id: 'ocid.instance' })
    }
    if (args[2] === 'create') {
      return ok({ id: `ocid.${args[1]}`, 'ip-address': '1.2.3.4' })
    }
    if (args[1] === 'route-table' && args[2] === 'get') {
      return ok({ id: 'ocid.rt', 'route-rules': existing.rules ?? [] })
    }
    if (key === 'iam availability-domain list') {
      return ok([{ name: 'AD-1' }, { name: 'AD-2' }])
    }
    if (key === 'compute image list') {
      return ok([{ id: 'ocid.image' }])
    }
    if (args[2] === 'list-vnics') {
      return ok([{ id: 'ocid.vnic' }])
    }
    if (key === 'network private-ip list') {
      return ok([{ id: 'ocid.private' }])
    }
    if (key === 'network public-ip update') {
      return ok({})
    }
    return ok(existing[`${args[0]} ${args[1]}`] ?? [])
  }
  return { oci, calls }
}

const FULL = {
  'network vcn': [{ id: 'ocid.vcn', 'display-name': 'news-bot-vcn', 'default-route-table-id': 'ocid.rt' }],
  'network internet-gateway': [{ id: 'ocid.igw', 'display-name': 'news-bot-igw' }],
  'network security-list': [{ id: 'ocid.sl', 'display-name': 'news-bot-ssh-only' }],
  'network subnet': [{ id: 'ocid.subnet', 'display-name': 'news-bot-subnet' }],
  'compute instance': [{ id: 'ocid.instance', 'display-name': 'news-bot-vm' }],
  'network public-ip': [
    { id: 'ocid.ip', 'display-name': 'news-bot-ip', 'ip-address': '9.9.9.9', 'assigned-entity-id': 'ocid.private' }
  ],
  rules: [{ destination: '0.0.0.0/0' }]
}

describe('provision-oci', () => {
  it('plan mode lists every change and makes none', () => {
    const { oci, calls } = fakeOci()
    const result = provision(oci, BASE)
    assert.equal(result.actions.length, 8)
    assert.ok(result.actions.some((action) => action.startsWith('create instance VM.Standard.A1.Flex')))
    assert.deepEqual(
      calls.filter((args) => MUTATING.test(args.slice(0, 4).join(' '))),
      []
    )
  })

  it('apply creates the missing resources, launches with the key file and the shape config, and attaches the reserved IP', () => {
    const { oci, calls } = fakeOci()
    const result = provision(oci, { ...BASE, apply: true })
    const launch = calls.find((args) => args[2] === 'launch')
    assert.equal(launch[launch.indexOf('--ssh-authorized-keys-file') + 1], '/k.pub')
    assert.deepEqual(JSON.parse(launch[launch.indexOf('--shape-config') + 1]), { ocpus: 1, memoryInGBs: 6 })
    const ingress = calls.find((args) => args[1] === 'security-list' && args[2] === 'create')
    assert.deepEqual(
      JSON.parse(ingress[ingress.indexOf('--ingress-security-rules') + 1]).map(
        (rule) => rule.tcpOptions.destinationPortRange
      ),
      [{ min: 22, max: 22 }]
    )
    assert.ok(calls.some((args) => args[1] === 'public-ip' && args[2] === 'update'))
    assert.ok(calls.some((args) => args[1] === 'route-table' && args[2] === 'update'))
    assert.equal(result.publicIp, '1.2.3.4')
  })

  it('creates nothing twice: with everything present, apply changes nothing', () => {
    const { oci, calls } = fakeOci(FULL)
    const result = provision(oci, { ...BASE, apply: true })
    assert.deepEqual(result.actions, [])
    assert.equal(result.publicIp, '9.9.9.9')
    assert.deepEqual(
      calls.filter((args) => MUTATING.test(args.slice(0, 4).join(' '))),
      []
    )
  })

  it('ignores a terminated instance of the same name', () => {
    const { oci } = fakeOci({
      ...FULL,
      'compute instance': [{ id: 'old', 'display-name': 'news-bot-vm', 'lifecycle-state': 'TERMINATED' }]
    })
    assert.ok(provision(oci, BASE).actions.some((action) => action.startsWith('create instance')))
  })

  it('refuses a shape that is not Always Free, and a size above the free limits, before any call', () => {
    const { oci, calls } = fakeOci()
    assert.throws(() => provision(oci, { ...BASE, shape: 'VM.Standard.E4.Flex' }), /not Always Free/)
    assert.throws(() => provision(oci, { ...BASE, ocpus: 8 }), /free up to 4 OCPU/)
    assert.throws(() => checkShape({ ...BASE, memoryGb: 64 }), ProvisionError)
    assert.equal(calls.length, 0)
  })

  it('tries the next availability domain on an "Out of host capacity" answer', () => {
    const capacity = { status: 1, stdout: '', stderr: 'ServiceError: Out of host capacity.' }
    const { oci, calls } = fakeOci({}, [capacity])
    provision(oci, { ...BASE, apply: true })
    const domains = calls
      .filter((args) => args[2] === 'launch')
      .map((args) => args[args.indexOf('--availability-domain') + 1])
    assert.deepEqual(domains, ['AD-1', 'AD-2'])
  })

  it('fails when every availability domain is out of capacity, and on any other launch error at once', () => {
    const capacity = { status: 1, stdout: '', stderr: 'Out of host capacity' }
    assert.throws(
      () => provision(fakeOci({}, [capacity, capacity]).oci, { ...BASE, apply: true }),
      /every availability domain/
    )
    const denied = { status: 1, stdout: '', stderr: 'NotAuthorized' }
    const { oci, calls } = fakeOci({}, [denied])
    assert.throws(() => provision(oci, { ...BASE, apply: true }), /NotAuthorized/)
    assert.equal(calls.filter((args) => args[2] === 'launch').length, 1)
  })

  it('reports a failed read of the CLI', () => {
    assert.throws(() => provision(() => ({ status: 1, stdout: '', stderr: 'bad profile' }), BASE), /bad profile/)
  })
})

describe('parseArguments', () => {
  it('reads the options, the environment and refuses unknown ones', () => {
    assert.equal(parseArguments(['--apply', '--name', 'x', '--ocpus', '2'], { OCI_COMPARTMENT_ID: 'c' }).ocpus, 2)
    assert.equal(parseArguments([], { OCI_COMPARTMENT_ID: 'c' }).apply, false)
    assert.throws(() => parseArguments([], {}), /compartment/)
    assert.throws(() => parseArguments(['--bogus'], { OCI_COMPARTMENT_ID: 'c' }), /unknown option/)
    assert.throws(() => parseArguments(['--name'], { OCI_COMPARTMENT_ID: 'c' }), /needs a value/)
  })
})

describe('prepare-vm.sh', () => {
  const script = fileURLToPath(new URL('./prepare-vm.sh', import.meta.url))

  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', script]).status, 0)
  })

  it('sends its steps to the VM over ssh with the key and the address', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ssh-stub-'))
    writeFileSync(join(dir, 'ssh'), `#!/bin/sh\necho "$@" > "${dir}/args"\ncat > "${dir}/stdin"\n`)
    chmodSync(join(dir, 'ssh'), 0o755)
    const result = spawnSync('sh', [script, '1.2.3.4', '/key'], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      encoding: 'utf8'
    })
    assert.equal(result.status, 0, result.stderr)
    const args = readFileSync(join(dir, 'args'), 'utf8')
    assert.match(args, /-i \/key .*ubuntu@1\.2\.3\.4/)
    const remote = readFileSync(join(dir, 'stdin'), 'utf8')
    assert.match(remote, /docker-ce/)
    assert.match(remote, /\/opt\/news-bot\/config/)
    assert.doesNotMatch(remote, /\.env/)
  })
})
