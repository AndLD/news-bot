// Tests of the scripts that prepare the VM, deploy to it and hold the process (prepare-vm.sh, prepare-vm-remote.sh, update.sh, hold.sh) and of the Podman unit, with every
// command that would reach the VM, the package manager or a container runtime stubbed: nothing leaves the machine. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const path = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url))
const PREPARE = path('prepare-vm.sh')
const REMOTE = path('prepare-vm-remote.sh')
const UPDATE = path('update.sh')
const HOLD = path('hold.sh')
const UNIT = path('news-bot.container')
const COMPOSE = path('compose.yaml')

/** Special answers of some stubs; every stub appends "<name> <arguments>" to the file `calls`. */
const ANSWERS = {
  ssh: 'cat > "$STUBS/stdin"',
  swapon: '[ -z "${SWAP_ACTIVE:-}" ] || echo "$SWAP_ACTIVE"',
  dpkg: '[ "$1" != -s ] || exit 1\necho amd64',
  podman: '[ "$1" != info ] || echo true',
  systemctl: '[ "$2" != is-active ] || echo inactive'
}
const STUBBED = ['ssh', 'sudo', 'swapon', 'systemctl', 'git', 'podman', 'docker', 'dpkg']

/** A folder of stubs, a home folder for the user of the VM, and a run of a script with them. */
function sandbox() {
  const stubs = mkdtempSync(join(tmpdir(), 'vm-stubs-'))
  const home = mkdtempSync(join(tmpdir(), 'vm-home-'))
  for (const name of STUBBED) {
    writeFileSync(join(stubs, name), `#!/bin/sh\necho "${name} $*" >> "$STUBS/calls"\n${ANSWERS[name] ?? ''}\n`)
    chmodSync(join(stubs, name), 0o755)
  }
  const run = (script, args = [], env = {}) => {
    const base = { ...process.env }
    delete base.NEWS_BOT_RUNTIME
    const result = spawnSync('sh', [script, ...args], {
      env: {
        ...base,
        PATH: `${stubs}:${process.env.PATH}`,
        HOME: home,
        USER: 'ubuntu',
        STUBS: stubs,
        NEWS_BOT_HOLD: join(home, 'hold'),
        ...env
      },
      encoding: 'utf8'
    })
    const calls = existsSync(join(stubs, 'calls')) ? readFileSync(join(stubs, 'calls'), 'utf8').trim().split('\n') : []
    return { ...result, calls }
  }
  return { stubs, home, run, hold: join(home, 'hold') }
}

/** The clone of the repository on the VM, as deploy/prepare-vm-remote.sh finds it after `git clone`. */
function fakeClone(home) {
  mkdirSync(join(home, 'news-bot', '.git'), { recursive: true })
  mkdirSync(join(home, 'news-bot', 'deploy'), { recursive: true })
  writeFileSync(join(home, 'news-bot', 'deploy', 'news-bot.container'), readFileSync(UNIT))
}

describe('prepare-vm.sh', () => {
  it('is valid shell, and so is the part that runs on the VM', () => {
    assert.equal(spawnSync('sh', ['-n', PREPARE]).status, 0)
    assert.equal(spawnSync('sh', ['-n', REMOTE]).status, 0)
  })

  it('sends the steps of the VM over ssh with the key and the address, for Podman by default', () => {
    const { stubs, run } = sandbox()
    const result = run(PREPARE, ['1.2.3.4', '/key'])
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.calls[0], /^ssh -i \/key .*ubuntu@1\.2\.3\.4 .*RUNTIME='podman'/)
    assert.equal(readFileSync(join(stubs, 'stdin'), 'utf8'), readFileSync(REMOTE, 'utf8'))
  })

  it('chooses Docker by the option or by the variable', () => {
    const byOption = sandbox().run(PREPARE, ['--runtime', 'docker', '1.2.3.4'])
    assert.equal(byOption.status, 0, byOption.stderr)
    assert.match(byOption.calls[0], /RUNTIME='docker'/)
    const byVariable = sandbox().run(PREPARE, ['1.2.3.4'], { NEWS_BOT_RUNTIME: 'docker' })
    assert.match(byVariable.calls[0], /RUNTIME='docker'/)
  })

  it('refuses an unknown runtime before it connects', () => {
    const result = sandbox().run(PREPARE, ['--runtime', 'lxc', '1.2.3.4'])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /unknown runtime 'lxc'/)
    assert.deepEqual(result.calls, [])
  })
})

describe('prepare-vm-remote.sh', () => {
  const prepare = (env, setup = () => {}) => {
    const box = sandbox()
    fakeClone(box.home)
    setup(box)
    const swap = join(box.home, 'swapfile')
    return {
      ...box,
      swap,
      result: box.run(REMOTE, [], { REPO: 'https://example.invalid/news-bot.git', SWAP_FILE: swap, ...env })
    }
  }

  it('installs rootless Podman, turns lingering on and installs the unit', () => {
    const { home, result } = prepare({ RUNTIME: 'podman' })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('sudo apt-get -y -qq install podman uidmap slirp4netns dbus-user-session'))
    assert.ok(result.calls.includes('sudo loginctl enable-linger ubuntu'))
    assert.ok(result.calls.includes('systemctl --user daemon-reload'))
    assert.equal(
      readFileSync(join(home, '.config/containers/systemd/news-bot.container'), 'utf8'),
      readFileSync(UNIT, 'utf8')
    )
    assert.equal(readFileSync(join(home, '.config/news-bot/runtime'), 'utf8'), 'podman\n')
    assert.ok(result.calls.some((call) => call.startsWith('podman info')))
    assert.ok(!result.calls.some((call) => /docker/.test(call)))
    assert.match(result.stdout, /prepared: rootless Podman works/)
  })

  it('installs Docker from its repository as the alternative', () => {
    const { home, result } = prepare({ RUNTIME: 'docker' })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.some((call) => /^sudo apt-get .*install docker-ce .*docker-compose-plugin$/.test(call)))
    assert.ok(result.calls.includes('sudo systemctl enable --now docker'))
    assert.ok(result.calls.includes('sudo docker run --rm hello-world'))
    assert.equal(readFileSync(join(home, '.config/news-bot/runtime'), 'utf8'), 'docker\n')
    assert.ok(!result.calls.some((call) => /podman|linger/.test(call)))
    assert.ok(!existsSync(join(home, '.config/containers/systemd/news-bot.container')))
  })

  it('creates and turns on a swap file when the VM has none', () => {
    const { swap, result } = prepare({ RUNTIME: 'podman' })
    assert.equal(result.status, 0, result.stderr)
    const swapCalls = result.calls.filter((call) => /fallocate|mkswap|swapon|fstab/.test(call))
    assert.deepEqual(swapCalls, [
      'swapon --show=NAME --noheadings',
      `sudo fallocate -l 2G ${swap}`,
      `sudo mkswap ${swap}`,
      `sudo swapon ${swap}`,
      'sudo tee -a /etc/fstab'
    ])
  })

  it('turns on an existing swap file without creating it again, and leaves an active swap alone', () => {
    const existing = prepare({ RUNTIME: 'podman' }, ({ home }) => writeFileSync(join(home, 'swapfile'), ''))
    assert.ok(!existing.result.calls.some((call) => /fallocate|mkswap/.test(call)))
    assert.ok(existing.result.calls.includes(`sudo swapon ${existing.swap}`))
    const active = prepare({ RUNTIME: 'podman', SWAP_ACTIVE: '/swapfile' })
    assert.equal(active.result.status, 0, active.result.stderr)
    assert.ok(!active.result.calls.some((call) => /fallocate|mkswap|sudo swapon|fstab/.test(call)))
  })

  it('refuses an unknown runtime before it changes anything', () => {
    const { result } = prepare({ RUNTIME: 'lxc' })
    assert.equal(result.status, 2)
    assert.deepEqual(result.calls, [])
  })
})

describe('update.sh', () => {
  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', UPDATE]).status, 0)
  })

  it('with Podman by default: installs the unit, builds the image and restarts the service', () => {
    const { home, run } = sandbox()
    const result = run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls, [
      'git fetch --tags origin',
      'git checkout v0.2.0',
      'systemctl --user daemon-reload',
      'podman build -t news-bot:local .',
      'systemctl --user restart news-bot',
      'podman image prune -f',
      'podman ps --all --filter name=news-bot'
    ])
    assert.equal(
      readFileSync(join(home, '.config/containers/systemd/news-bot.container'), 'utf8'),
      readFileSync(UNIT, 'utf8')
    )
  })

  it('with no tag, deploys the tip of main', () => {
    const result = sandbox().run(UPDATE)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls.slice(0, 3), [
      'git fetch --tags origin',
      'git checkout main',
      'git pull --ff-only origin main'
    ])
  })

  it('uses the runtime recorded by prepare-vm.sh, and the variable and the option before it', () => {
    const recorded = sandbox()
    mkdirSync(join(recorded.home, '.config/news-bot'), { recursive: true })
    writeFileSync(join(recorded.home, '.config/news-bot/runtime'), 'docker\n')
    const result = recorded.run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls.slice(2), [
      'docker compose -f deploy/compose.yaml up -d --build',
      'docker image prune -f',
      'docker compose -f deploy/compose.yaml ps'
    ])
    assert.ok(recorded.run(UPDATE, ['--runtime', 'podman'], {}).calls.some((call) => call.startsWith('podman build')))
    const byVariable = sandbox().run(UPDATE, [], { NEWS_BOT_RUNTIME: 'docker' })
    assert.ok(byVariable.calls.some((call) => call.startsWith('docker compose')))
  })

  it('with Podman, updates a held process but does not start it, and says so', () => {
    const { home, hold, run } = sandbox()
    writeFileSync(hold, '2026-12-03 10:00 UTC\n')
    const result = run(UPDATE, ['v0.2.0'], { NEWS_BOT_HOLD: hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('podman build -t news-bot:local .'))
    assert.ok(existsSync(join(home, '.config/containers/systemd/news-bot.container')))
    assert.ok(!result.calls.some((call) => /systemctl --user (re)?start/.test(call)))
    assert.match(result.stdout, /news-bot is held .*not started/)
  })

  it('with Docker, builds the image of a held process but does not start it', () => {
    const { hold, run } = sandbox()
    writeFileSync(hold, '')
    const result = run(UPDATE, ['--runtime', 'docker', 'v0.2.0'], { NEWS_BOT_HOLD: hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('docker compose -f deploy/compose.yaml build'))
    assert.ok(!result.calls.some((call) => / up /.test(call)))
    assert.match(result.stdout, /news-bot is held .*not started/)
  })

  it('refuses an unknown runtime before it changes anything', () => {
    const result = sandbox().run(UPDATE, ['--runtime', 'lxc'])
    assert.equal(result.status, 2)
    assert.deepEqual(result.calls, [])
  })
})

describe('hold.sh', () => {
  const runHold = (args, env = {}) => {
    const box = sandbox()
    return { ...box, result: box.run(HOLD, args, { NEWS_BOT_HOLD: box.hold, ...env }) }
  }

  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', HOLD]).status, 0)
  })

  it('stop puts the hold, then stops the service, and prints the state', () => {
    const { hold, result } = runHold(['stop'])
    assert.equal(result.status, 0, result.stderr)
    assert.ok(existsSync(hold))
    assert.deepEqual(result.calls, [
      'systemctl --user stop news-bot',
      'systemctl --user is-active news-bot',
      'podman ps --all --filter name=news-bot'
    ])
    assert.match(result.stdout, /^hold: on since \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/m)
    assert.match(result.stdout, /^service: inactive$/m)
  })

  it('start removes the hold, then starts the service', () => {
    const box = sandbox()
    writeFileSync(box.hold, '2026-12-03 10:00 UTC\n')
    const result = box.run(HOLD, ['start'], { NEWS_BOT_HOLD: box.hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(!existsSync(box.hold))
    assert.equal(result.calls[0], 'systemctl --user start news-bot')
    assert.match(result.stdout, /^hold: off$/m)
  })

  it('status changes nothing', () => {
    const box = sandbox()
    writeFileSync(box.hold, '2026-12-03 10:00 UTC\n')
    const result = box.run(HOLD, ['status'], { NEWS_BOT_HOLD: box.hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(existsSync(box.hold))
    assert.ok(!result.calls.some((call) => /stop|start/.test(call)))
    assert.match(result.stdout, /^hold: on since 2026-12-03 10:00 UTC/m)
  })

  it('with Docker, stops and starts the Compose service of the clone', () => {
    const stop = runHold(['stop'], { NEWS_BOT_RUNTIME: 'docker', NEWS_BOT_CLONE: '/clone' })
    assert.equal(stop.result.status, 0, stop.result.stderr)
    assert.deepEqual(stop.result.calls, [
      'docker compose -f /clone/deploy/compose.yaml stop',
      'docker compose -f /clone/deploy/compose.yaml ps --all'
    ])
    const start = runHold(['start'], { NEWS_BOT_RUNTIME: 'docker', NEWS_BOT_CLONE: '/clone' })
    assert.equal(start.result.calls[0], 'docker compose -f /clone/deploy/compose.yaml up -d')
  })

  it('uses the runtime recorded by prepare-vm.sh', () => {
    const box = sandbox()
    mkdirSync(join(box.home, '.config/news-bot'), { recursive: true })
    writeFileSync(join(box.home, '.config/news-bot/runtime'), 'docker\n')
    const result = box.run(HOLD, ['status'], { NEWS_BOT_HOLD: box.hold })
    assert.match(result.calls[0], /^docker compose /)
  })

  it('refuses an unknown action or runtime before it changes anything', () => {
    const action = runHold(['restart'])
    assert.equal(action.result.status, 2)
    assert.match(action.result.stderr, /usage: deploy\/hold\.sh stop\|start\|status/)
    const runtime = runHold(['stop'], { NEWS_BOT_RUNTIME: 'lxc' })
    assert.equal(runtime.result.status, 2)
    for (const { hold, result } of [action, runtime]) {
      assert.deepEqual(result.calls, [])
      assert.ok(!existsSync(hold))
    }
  })
})

describe('news-bot.container', () => {
  const unit = readFileSync(UNIT, 'utf8')
  const compose = readFileSync(COMPOSE, 'utf8')

  it('runs the image update.sh builds, never a pulled one', () => {
    assert.match(unit, /^Image=localhost\/news-bot:local$/m)
    assert.match(unit, /^PodmanArgs=.*--pull=never/m)
  })

  it('reads the same environment file and config folder as the Compose file', () => {
    assert.match(unit, /^EnvironmentFile=\/opt\/news-bot\/news-bot\.env$/m)
    assert.match(compose, /env_file: \/opt\/news-bot\/news-bot\.env$/m)
    const volume = '/opt/news-bot/config:/app/packages/bot/config:ro'
    assert.match(unit, new RegExp(`^Volume=${volume}$`, 'm'))
    assert.ok(compose.includes(`- ${volume}`))
  })

  it('does not start while the hold of hold.sh exists, not even at boot', () => {
    assert.match(unit, /^ConditionPathExists=!\/opt\/news-bot\/hold$/m)
    assert.ok(readFileSync(HOLD, 'utf8').includes('/opt/news-bot/hold'))
    assert.ok(readFileSync(UPDATE, 'utf8').includes('/opt/news-bot/hold'))
  })

  it('comes back after a crash and starts at boot, and keeps its log within 10 MB', () => {
    assert.match(unit, /^Restart=always$/m)
    assert.match(unit, /^WantedBy=default\.target$/m)
    assert.match(unit, /^LogDriver=k8s-file$/m)
    assert.match(unit, /--log-opt max-size=10m/)
  })
})
