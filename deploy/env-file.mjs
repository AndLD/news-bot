#!/usr/bin/env node
// Writes the environment file of the VM from the values of the GitHub environment `production`, which the workflow Deploy passes as variables
// of the process (.github/workflows/deploy.yml). It takes the names from .env.example, so a new variable is never left out: a name the
// environment lacks (or holds empty) fails the run, naming it. It prints names and a count only, never a value.
//
// Usage: node deploy/env-file.mjs <output file>      (the file is created readable by its owner only)
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnvFile } from './sync-github-env.mjs'

const EXAMPLE = fileURLToPath(new URL('../.env.example', import.meta.url))

/**
 * The lines `KEY=value` of the environment file, in the order of .env.example, from the values of `env`.
 * Throws an Error that names (without values) each name that is missing or empty, and each value on more than one line.
 */
export function environmentFile(exampleText, env) {
  const names = [...parseEnvFile(exampleText).keys()]
  const missing = names.filter((name) => !env[name])
  if (missing.length > 0) {
    throw new Error(
      `the environment production lacks ${missing.join(', ')}: set them (deployment guide, section 5) and run the deployment again`
    )
  }
  const multiline = names.filter((name) => /[\r\n]/.test(env[name]))
  if (multiline.length > 0) {
    throw new Error(
      `the value of ${multiline.join(', ')} has more than one line: an environment file holds one line per value`
    )
  }
  return names.map((name) => `${name}=${env[name]}\n`).join('')
}

function main() {
  const output = process.argv[2]
  if (!output) {
    process.stderr.write('usage: node deploy/env-file.mjs <output file>\n')
    process.exitCode = 2
    return
  }
  try {
    const text = environmentFile(readFileSync(EXAMPLE, 'utf8'), process.env)
    // Created with the owner's rights only, before a value is written
    const file = openSync(output, 'w', 0o600)
    writeSync(file, text)
    closeSync(file)
    process.stdout.write(`env-file: wrote ${text.split('\n').length - 1} values (the names of .env.example)\n`)
  } catch (error) {
    process.stderr.write(`env-file: ${error.message}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
