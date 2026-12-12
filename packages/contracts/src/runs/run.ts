import {
  DEFAULT_RUNNER_GROUP,
  RUN_STATE,
  RUN_TRIGGER,
  SKIP_REASON,
  STAGE,
  STAGE_STATE,
  stageQueueName,
  type QueueDefinition,
  type RunStage
} from '@news-bot/kernel/terms'
import { z } from 'zod'

const stageSchema = z.object({
  state: z.enum(STAGE_STATE),
  /** The tries of the stage so far. */
  attempts: z.number().int(),
  error: z.string().optional(),
  startedAt: z.iso.datetime().optional(),
  finishedAt: z.iso.datetime().optional()
})

/** A run as the API answers it, with each stage's state and error (the product's bots, The runs). */
export const runSchema = z.object({
  id: z.uuid(),
  botId: z.uuid(),
  trigger: z.enum(RUN_TRIGGER),
  state: z.enum(RUN_STATE),
  /** The version of the bot's configuration that the run took at its start. */
  botVersion: z.number().int(),
  skipReason: z.enum(SKIP_REASON).optional(),
  /** The publication times the run looks at: from the end of the last finished run's window, at most the look-back limit. */
  timeWindow: z.object({ from: z.iso.datetime(), to: z.iso.datetime() }).optional(),
  stages: z.object({ search: stageSchema, writing: stageSchema, publishing: stageSchema }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
})

export const runListSchema = z.object({ runs: z.array(runSchema) })

export type Run = z.infer<typeof runSchema>
export type RunList = z.infer<typeof runListSchema>

/** A job of a group's `runs` queue: start a bot's run (a schedule's tick). */
export const runJobSchema = z.object({ botId: z.uuid(), trigger: z.enum(RUN_TRIGGER) })
export type RunJob = z.infer<typeof runJobSchema>

/** A job of a stage's queue: move one run through that stage. */
export const stageJobSchema = z.object({ runId: z.uuid() })
export type StageJob = z.infer<typeof stageJobSchema>

/** The queue of the starts of the runs of a runner group (record 0004). */
export const runsQueue = (group: string = DEFAULT_RUNNER_GROUP): QueueDefinition<RunJob> => ({
  name: stageQueueName(STAGE.Runs, group),
  parse: (value) => runJobSchema.parse(value)
})

/** The queue of a stage of the runs of a runner group (record 0004). */
export const stageQueue = (stage: RunStage, group: string = DEFAULT_RUNNER_GROUP): QueueDefinition<StageJob> => ({
  name: stageQueueName(stage, group),
  parse: (value) => stageJobSchema.parse(value)
})
