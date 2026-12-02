/** Gives the ids of the things the application creates (a search run, a news item). */
export interface IdGenerator {
  next(): string
}
