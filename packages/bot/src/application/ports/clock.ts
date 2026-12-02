/** The source of the current time (stack §3): code reads the time from an injected clock, never from `Date.now()`. */
export interface Clock {
  now(): Date
}
