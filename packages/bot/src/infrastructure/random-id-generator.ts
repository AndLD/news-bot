import { randomUUID } from 'node:crypto'

import type { IdGenerator } from '../application/ports/id-generator'

/** The ids of production: random UUIDs. */
export class RandomIdGenerator implements IdGenerator {
  next(): string {
    return randomUUID()
  }
}
