import { fork, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** The root of packages/bot, the working directory of the process as in production. */
export const PACKAGE_ROOT = join(__dirname, '..', '..', '..')
/** The built entry point the process starts from: the e2e command builds it first. */
export const BUILT_MAIN = join(PACKAGE_ROOT, 'dist', 'main.js')
const CLOCK_PRELOAD = join(__dirname, 'controlled-clock.cjs')

/** The variable that seeds the controlled clock of the process (read by controlled-clock.cjs). */
export const CLOCK_START_VARIABLE = 'E2E_CLOCK_START'
/** The messages of the controlled clock, as controlled-clock.cjs names them. */
const ClockMessage = { Set: 'e2e-clock:set', Read: 'e2e-clock:read', Now: 'e2e-clock:now' } as const

const DEFAULT_WAIT_MS = 10000

/** How the process ended. */
export interface Exit {
  readonly code: number | null
  readonly signal: NodeJS.Signals | null
}

/** A line the process logged, parsed from its JSON. */
export type LogLine = Readonly<Record<string, unknown>>

/** What to start the process with. */
export interface BotProcessOptions {
  /** The whole environment of the process: nothing of the test process leaks into it. */
  readonly environment: Readonly<Record<string, string>>
  /** The time the process's clock starts at; the real time when left out. */
  readonly clockStart?: Date
}

function isClockNow(message: unknown): message is { type: typeof ClockMessage.Now; at: number } {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === ClockMessage.Now &&
    typeof (message as { at?: unknown }).at === 'number'
  )
}

/**
 * The built process of the bot, started as in production (`node dist/main.js` in packages/bot) with the controlled clock preloaded. It keeps
 * the JSON lines the process logs, and a spec reads them, moves the clock, and stops the process with a signal.
 */
export class BotProcess {
  /** Every line the process logged to standard output, parsed, oldest first. */
  readonly logs: LogLine[] = []
  /** Whatever the process wrote to standard error, for the message of a failed spec. */
  stderr = ''
  /** Resolves when the process has ended. */
  readonly exited: Promise<Exit>
  private exit: Exit | undefined
  private readonly logged = new EventTarget()

  private constructor(private readonly child: ChildProcess) {
    let buffered = ''
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      buffered += chunk
      const lines = buffered.split('\n')
      buffered = lines.pop() ?? ''
      for (const line of lines.filter((text) => text.trim().length > 0)) {
        this.logs.push(JSON.parse(line) as LogLine)
      }
      this.logged.dispatchEvent(new Event('line'))
    })
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
      this.stderr += chunk
    })
    this.exited = new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        this.exit = { code, signal }
        this.logged.dispatchEvent(new Event('line'))
        resolve(this.exit)
      })
    })
  }

  /** Starts the built process; throws when it is not built. */
  static start(options: BotProcessOptions): BotProcess {
    if (!existsSync(BUILT_MAIN)) {
      throw new Error(`${BUILT_MAIN} is missing: run the e2e command, which builds packages/bot first`)
    }
    const clock: Record<string, string> = options.clockStart
      ? { [CLOCK_START_VARIABLE]: options.clockStart.toISOString() }
      : {}
    const child = fork(BUILT_MAIN, [], {
      cwd: PACKAGE_ROOT,
      env: { ...options.environment, ...clock },
      execArgv: ['--require', CLOCK_PRELOAD],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    })
    return new BotProcess(child)
  }

  /** Whether the process is still running. */
  get running(): boolean {
    return this.exit === undefined
  }

  /** The messages (`msg`) of the logged lines, oldest first. */
  messages(): unknown[] {
    return this.logs.map((line) => line['msg'])
  }

  /** Resolves with the first logged line whose message is `message`; rejects when the process ends first or after `timeoutMs`. */
  waitForLog(message: string, timeoutMs = DEFAULT_WAIT_MS): Promise<LogLine> {
    return new Promise((resolve, reject) => {
      const check = (): void => {
        const line = this.logs.find((candidate) => candidate['msg'] === message)
        if (line) {
          finish()
          resolve(line)
        } else if (this.exit) {
          finish()
          reject(
            new Error(`The process ended (${JSON.stringify(this.exit)}) before logging "${message}". ${this.stderr}`)
          )
        }
      }
      const timer = setTimeout(() => {
        finish()
        reject(new Error(`The process did not log "${message}" within ${String(timeoutMs)} ms. ${this.stderr}`))
      }, timeoutMs)
      const finish = (): void => {
        clearTimeout(timer)
        this.logged.removeEventListener('line', check)
      }
      this.logged.addEventListener('line', check)
      check()
    })
  }

  /** Sets the clock of the process to `at`; resolves with the time the process then reads. */
  setClock(at: Date): Promise<Date> {
    return this.askClock({ type: ClockMessage.Set, at: at.getTime() })
  }

  /** Reads the clock of the process. */
  readClock(): Promise<Date> {
    return this.askClock({ type: ClockMessage.Read })
  }

  /** Sends `signal` (SIGTERM by default) and resolves with how the process ended; kills it when it has not ended after `timeoutMs`. */
  async stop(signal: NodeJS.Signals = 'SIGTERM', timeoutMs = DEFAULT_WAIT_MS): Promise<Exit> {
    if (this.exit) {
      return this.exit
    }
    this.child.kill(signal)
    const timer = setTimeout(() => this.child.kill('SIGKILL'), timeoutMs)
    const exit = await this.exited
    clearTimeout(timer)
    return exit
  }

  private askClock(message: { type: string; at?: number }): Promise<Date> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.child.off('message', answer)
        reject(new Error('The controlled clock of the process did not answer'))
      }, DEFAULT_WAIT_MS)
      const answer = (reply: unknown): void => {
        if (isClockNow(reply)) {
          clearTimeout(timer)
          this.child.off('message', answer)
          resolve(new Date(reply.at))
        }
      }
      this.child.on('message', answer)
      this.child.send(message)
    })
  }
}
