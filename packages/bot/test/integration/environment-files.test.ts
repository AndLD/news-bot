import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REPOSITORY_ROOT = resolve(__dirname, '../../../..')
const DEVELOPMENT_FILE = '.env.development'
const PRODUCTION_FILE = '.env.production'
const EXAMPLE_FILE = '.env.example'
const START_SCRIPT = 'start:development'
const MARKER = 'NEWS_BOT_ENVIRONMENT_MARKER'

/** The command of the root script that starts the process with the values of the development environment. */
function startCommand(): string {
  const { scripts } = JSON.parse(readFileSync(join(REPOSITORY_ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>
  }
  return scripts[START_SCRIPT] ?? ''
}

/** Whether Git ignores a path at the root of the repository (`git check-ignore` exits 0 for an ignored path, 1 otherwise). */
function isIgnored(path: string): boolean {
  return spawnSync('git', ['check-ignore', '-q', path], { cwd: REPOSITORY_ROOT }).status === 0
}

describe('the environment files', () => {
  it('keeps the values of each environment out of Git, and the list of the names in it', () => {
    expect(isIgnored(DEVELOPMENT_FILE)).toBe(true)
    expect(isIgnored(PRODUCTION_FILE)).toBe(true)
    expect(isIgnored(EXAMPLE_FILE)).toBe(false)
  })

  describe(`the script ${START_SCRIPT}`, () => {
    let directory: string

    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), 'environment-files-'))
    })

    afterEach(() => {
      rmSync(directory, { recursive: true, force: true })
    })

    /** Runs the command of the script in a folder laid out like the repository, with a stub process that prints the marker it was given. */
    function runStart(): { status: number | null; stdout: string; stderr: string } {
      const entry = join(directory, 'packages/bot/dist')
      mkdirSync(entry, { recursive: true })
      writeFileSync(join(entry, 'main.js'), `process.stdout.write(process.env.${MARKER} ?? 'none')\n`)
      const result = spawnSync('sh', ['-c', startCommand()], {
        cwd: directory,
        encoding: 'utf8',
        env: { PATH: process.env['PATH'] ?? '' }
      })
      return { status: result.status, stdout: result.stdout, stderr: result.stderr }
    }

    it('stops with an error that names a missing file, instead of starting with an empty configuration', () => {
      const result = runStart()
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain(DEVELOPMENT_FILE)
      expect(result.stdout).toBe('')
    })

    it(`gives the process the values of ${DEVELOPMENT_FILE}`, () => {
      writeFileSync(join(directory, DEVELOPMENT_FILE), `${MARKER}=development\n`)
      writeFileSync(join(directory, PRODUCTION_FILE), `${MARKER}=production\n`)
      expect(runStart()).toMatchObject({ status: 0, stdout: 'development' })
    })
  })
})
