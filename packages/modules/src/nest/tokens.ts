/** The store's client that the composition root of a process provides to every module (record 0003). */
export const DATABASE = Symbol('Database')

/** The process's `Clock` (packages/kernel). */
export const CLOCK = Symbol('Clock')

/**
 * What a handler of a controller answers. A union, because the decorators' metadata of a class type such as `Promise` holds a fallback that
 * never runs, an uncovered branch of every handler (the API's health controller does the same).
 */
export type Answer<Value> = Value | Promise<Value>
