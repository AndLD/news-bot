/** How a finished search run ended. */
export const RunOutcome = {
  Succeeded: 'succeeded',
  Failed: 'failed'
} as const

export type RunOutcome = (typeof RunOutcome)[keyof typeof RunOutcome]
