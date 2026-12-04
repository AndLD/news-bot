/** What started a search run: a time of the schedule, or an administrator's `/run` (a manual run). */
export const RunTrigger = {
  Scheduled: 'scheduled',
  Manual: 'manual'
} as const

export type RunTrigger = (typeof RunTrigger)[keyof typeof RunTrigger]
