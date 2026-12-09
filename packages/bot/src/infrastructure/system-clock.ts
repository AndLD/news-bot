import type { Clock } from '../application/ports/clock'

/** The clock of production: the time of the machine. */
export class SystemClock implements Clock {
  now(): Date {
    return new Date()
  }
}
