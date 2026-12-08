import { z } from 'zod'

/** One event of the model's answer: the new candidates that report it, and the stored item of the same event, or null. */
export interface EventAnswerItem {
  readonly refs: readonly string[]
  readonly storedRef: string | null
}

export interface EventAnswer {
  readonly events: readonly EventAnswerItem[]
}

/** An event read from the answer and checked against the request: its new candidates, at least one, and its stored item or null. */
export interface Event<Candidate> {
  readonly members: readonly [Candidate, ...Candidate[]]
  readonly storedRef: string | null
}

/** The events an answer gives, in its order, and the problems that make it malformed (none when it is usable). */
export interface ReadEvents<Candidate> {
  readonly events: readonly Event<Candidate>[]
  readonly problems: readonly string[]
}

/** The text Gemini writes at times where the schema allows a string or null and it means null (seen with 500 stored items, I-14). */
const NULL_AS_TEXT = 'null'

/**
 * The events of `answer` for the new candidates of the request, by reference. The answer is malformed when an event names no candidate, when a
 * reference is unknown or in more than one event, when a candidate is in no event, or when a stored reference is not one of the request;
 * the text "null" for a stored reference, which is no reference, is read as null.
 */
export function readEventAnswer<Candidate>(
  answer: EventAnswer,
  candidates: ReadonlyMap<string, Candidate>,
  storedRefs: ReadonlySet<string>
): ReadEvents<Candidate> {
  const events: Event<Candidate>[] = []
  const problems: string[] = []
  const placed = new Set<string>()
  answer.events.forEach((event, index) => {
    const members: Candidate[] = []
    for (const ref of event.refs) {
      const candidate = candidates.get(ref)
      if (candidate === undefined) {
        problems.push(`the reference "${ref}" is not a new candidate`)
      } else if (placed.has(ref)) {
        problems.push(`the candidate ${ref} is in more than one event`)
      } else {
        placed.add(ref)
        members.push(candidate)
      }
    }
    const [first, ...rest] = members
    const storedRef = event.storedRef === NULL_AS_TEXT ? null : event.storedRef
    if (storedRef !== null && !storedRefs.has(storedRef)) {
      problems.push(`the event ${String(index + 1)} names "${storedRef}", which is no stored item of the request`)
    } else if (first === undefined) {
      problems.push(`the event ${String(index + 1)} names no new candidate`)
    } else {
      events.push({ members: [first, ...rest], storedRef })
    }
  })
  for (const ref of candidates.keys()) {
    if (!placed.has(ref)) {
      problems.push(`the candidate ${ref} is in no event`)
    }
  }
  return { events, problems }
}

/**
 * The schema of the answer to a grouping of `candidates` by event against the stored items `storedRefs`. Its JSON schema does not list the
 * references, so it does not grow with the request (I-14: Gemini refuses a large one); an answer that `readEventAnswer` finds malformed does not
 * parse (and is asked for once more).
 */
export function eventAnswerSchema(
  candidates: ReadonlyMap<string, unknown>,
  storedRefs: ReadonlySet<string>
): z.ZodType<EventAnswer> {
  return z
    .object({
      events: z.array(
        z.object({
          refs: z.array(z.string()),
          storedRef: storedRefs.size === 0 ? z.null() : z.string().nullable()
        })
      )
    })
    .superRefine((answer, context) => {
      for (const problem of readEventAnswer(answer, candidates, storedRefs).problems) {
        context.addIssue({ code: 'custom', message: problem })
      }
    })
}
