/** What the log keeps of an error: no other property of it, because a library may hang a request and its secrets there. */
export interface SerializedError {
  readonly type: string
  readonly message: string
  readonly stack?: string | undefined
  readonly code?: string | number | undefined
  readonly cause?: SerializedError | undefined
}

/** A chain of causes is cut here, so a cycle cannot hang the logger. */
const DEEPEST_CAUSE = 5

/** An error of a log line: its type, message, stack, code and cause. */
export function serializeError(error: unknown): SerializedError {
  return serialize(error, 0)
}

function serialize(error: unknown, depth: number): SerializedError {
  if (!(error instanceof Error)) {
    return { type: typeof error, message: String(error) }
  }
  const { code, error: underlying } = error as Error & { code?: unknown; error?: unknown }
  // The Telegram library keeps the network error behind its own in `error`, not in `cause`
  const cause = error.cause ?? (underlying instanceof Error ? underlying : undefined)
  return {
    type: error.constructor.name,
    message: error.message,
    stack: error.stack,
    code: typeof code === 'string' || typeof code === 'number' ? code : undefined,
    cause: cause === undefined || depth === DEEPEST_CAUSE ? undefined : serialize(cause, depth + 1)
  }
}
