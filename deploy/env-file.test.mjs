// Tests of deploy/env-file.mjs, which writes the environment file of the VM from the values of the GitHub environment. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { environmentFile } from './env-file.mjs'
import { parseEnvFile } from './sync-github-env.mjs'

const SCRIPT = fileURLToPath(new URL('./env-file.mjs', import.meta.url))
const EXAMPLE = readFileSync(fileURLToPath(new URL('../.env.example', import.meta.url)), 'utf8')
const NAMES = [...parseEnvFile(EXAMPLE).keys()]
/** A value for each name of .env.example that no assertion could mistake for another. */
const VALUES = Object.fromEntries(NAMES.map((name) => [name, `value-of-${name.toLowerCase()}`]))

function run(env) {
  const output = join(mkdtempSync(join(tmpdir(), 'env-file-')), 'news-bot.env')
  const base = Object.fromEntries(Object.entries(process.env).filter(([name]) => !NAMES.includes(name)))
  const result = spawnSync(process.execPath, [SCRIPT, output], { env: { ...base, ...env }, encoding: 'utf8' })
  return { ...result, output }
}

describe('env-file.mjs', () => {
  it('writes every name of .env.example, in its order, one KEY=value per line', () => {
    assert.equal(environmentFile(EXAMPLE, VALUES), NAMES.map((name) => `${name}=${VALUES[name]}\n`).join(''))
  })

  it('creates the file readable by its owner only, and prints a count, never a value', () => {
    const result = run(VALUES)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readFileSync(result.output, 'utf8'), environmentFile(EXAMPLE, VALUES))
    assert.equal(statSync(result.output).mode & 0o777, 0o600)
    assert.match(result.stdout, new RegExp(`wrote ${NAMES.length} values`))
    assert.doesNotMatch(result.stdout + result.stderr, /value-of-/)
  })

  it('fails, naming each name the environment lacks or holds empty, and writes nothing', () => {
    const result = run({ ...VALUES, MONGODB_URI: undefined, LOG_LEVEL: '' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /lacks MONGODB_URI, LOG_LEVEL:/)
    assert.doesNotMatch(result.stdout + result.stderr, /value-of-/)
    assert.throws(() => statSync(result.output), { code: 'ENOENT' })
  })

  it('refuses a value on more than one line, naming it without the value', () => {
    assert.throws(
      () => environmentFile(EXAMPLE, { ...VALUES, TELEGRAM_CHANNELS: 'value-of-a\nvalue-of-b' }),
      (error) => /TELEGRAM_CHANNELS has more than one line/.test(error.message) && !/value-of-/.test(error.message)
    )
  })
})
