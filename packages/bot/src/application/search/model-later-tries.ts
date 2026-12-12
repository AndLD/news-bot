import { LanguageModelUnavailable } from '../errors/language-model-unavailable'
import type { Clock } from '../ports/clock'

const MINUTE_MS = 60_000

/**
 * The waits before the later tries of a model stage that no model could answer (I-35): the stage is tried again 10 minutes after it failed,
 * and once more 15 minutes after that, so about 10 and 25 minutes later, long enough for an overload of Gemini to pass.
 */
export const MODEL_LATER_WAITS_MS: readonly number[] = [10 * MINUTE_MS, 15 * MINUTE_MS]

/** How a run tries its model stages again later; a test passes short waits and a fake sleep. */
export interface ModelLaterTriesSettings {
  /** The waits before each later try, in order; the run fails when they are spent. */
  readonly waitsMs: readonly number[]
  /** Waits; it rejects when the bot stops, which fails the run. */
  readonly sleep: (ms: number) => Promise<void>
  /** The next scheduled run after a moment, if any: a later try is made only if it starts before it, inside the run's slot. */
  readonly nextRunAfter?: (from: Date) => Date | undefined
}

/** The part of the logger the later tries write to. */
export interface ModelLaterTriesLog {
  warn(fields: object, message: string): void
}

/** The stages of a run that ask the language model. */
export const ModelStage = { Selection: 'selection', Deduplication: 'deduplication' } as const
export type ModelStage = (typeof ModelStage)[keyof typeof ModelStage]

/**
 * The later tries of one run's model stages (I-35). A stage that fails because no model was available (`LanguageModelUnavailable`, an
 * overload on both models) is tried again after the next wait, with the candidates the run has already found; the waits are shared by the
 * stages of the run. When the waits are spent, or the next try would start after the next scheduled run, the failure stands and fails the run,
 * its error saying how many later tries were made. Any other failure passes through at once. Without settings, no later try is made.
 */
export class ModelLaterTries {
  private made = 0

  constructor(
    private readonly settings: ModelLaterTriesSettings | undefined,
    private readonly clock: Clock,
    private readonly log: ModelLaterTriesLog | undefined,
    private readonly runId: string,
    private readonly runStartedAt: Date
  ) {}

  async run<T>(stage: ModelStage, work: () => Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await work()
      } catch (error) {
        if (!(error instanceof LanguageModelUnavailable)) {
          throw error
        }
        const waitMs = this.nextWait()
        if (waitMs === undefined) {
          throw this.made === 0
            ? error
            : new LanguageModelUnavailable(`${error.reason}, later tries made: ${String(this.made)}`, error)
        }
        this.made += 1
        this.log?.warn(
          { runId: this.runId, stage, waitMinutes: waitMs / MINUTE_MS, laterTry: this.made, reason: error.reason },
          'no language model is available, the stage is tried again later'
        )
        await this.settings?.sleep(waitMs)
      }
    }
  }

  /** The wait before the next later try, or undefined when there is none left or it would start after the next scheduled run. */
  private nextWait(): number | undefined {
    const waitMs = this.settings?.waitsMs[this.made]
    if (waitMs === undefined) {
      return undefined
    }
    const nextRun = this.settings?.nextRunAfter?.(this.runStartedAt)
    const tryAt = this.clock.now().getTime() + waitMs
    return nextRun !== undefined && tryAt >= nextRun.getTime() ? undefined : waitMs
  }
}
