import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REPOSITORY_ROOT = resolve(__dirname, '../../../..')
const PACKAGE_ROOT = resolve(__dirname, '../..')
const MANUAL_FILE = '.env.manual'
const PRINT_KEY = 'process.stdout.write(process.env.GEMINI_API_KEY ?? "none")'

/** The `--env-file-if-exists` option of the `test:manual` script, pointed at another file. */
function manualOption(file: string): string {
  const { scripts } = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>
  }
  const script = scripts['test:manual'] ?? ''
  const option = /--env-file-if-exists=(\S+)/.exec(script)?.[1] ?? ''
  expect(option).toBe(`../../${MANUAL_FILE}`)
  expect(resolve(PACKAGE_ROOT, option)).toBe(join(REPOSITORY_ROOT, MANUAL_FILE))
  return `--env-file-if-exists=${file}`
}

function keyAfterLoading(file: string): string {
  return execFileSync(process.execPath, [manualOption(file), '-e', PRINT_KEY], {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'] ?? '' }
  })
}

describe('the environment file of the manual tests', () => {
  let directory: string

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'manual-env-'))
  })

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  it('is optional: a missing file leaves the keys unset', () => {
    expect(keyAfterLoading(join(directory, MANUAL_FILE))).toBe('none')
  })

  it('gives the test process the keys it holds', () => {
    const file = join(directory, MANUAL_FILE)
    writeFileSync(file, 'GEMINI_API_KEY=fake-key-for-the-test\n')
    expect(keyAfterLoading(file)).toBe('fake-key-for-the-test')
  })

  it('is listed for the worktrees and ignored by Git', () => {
    expect(readFileSync(join(REPOSITORY_ROOT, '.worktreeinclude'), 'utf8').split('\n')).toContain(MANUAL_FILE)
    expect(() => execFileSync('git', ['check-ignore', '-q', MANUAL_FILE], { cwd: REPOSITORY_ROOT })).not.toThrow()
  })
})
