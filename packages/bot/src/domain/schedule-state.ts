/** Whether the scheduled search runs start: an administrator pauses and resumes them; a manual run starts in either state. */
export const ScheduleState = {
  Running: 'running',
  Paused: 'paused'
} as const

export type ScheduleState = (typeof ScheduleState)[keyof typeof ScheduleState]
