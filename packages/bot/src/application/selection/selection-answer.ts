import { z } from 'zod'

import { Importance } from '../../domain/importance'
import type { SearchCriteria } from '../../domain/search-criteria'
import { SELECTION_VERDICTS, SelectionVerdict } from '../../domain/selection-verdict'
import type { TopicPlacement } from '../../domain/topic-placement'

/** The model's judgement of one candidate, as it answers it (design record 0001): the fields a verdict does not use are null. */
export interface SelectionAnswerItem {
  readonly ref: string
  readonly verdict: SelectionVerdict
  readonly topicId: string | null
  readonly partId: string | null
  readonly importance: number | null
  readonly excludedGroup: string | null
}

export interface SelectionAnswer {
  readonly items: readonly SelectionAnswerItem[]
}

/** A judgement of one candidate, read from the answer and checked against the request. */
export type Judgement<Candidate> =
  | {
      readonly verdict: typeof SelectionVerdict.Keep
      readonly candidate: Candidate
      readonly placement: TopicPlacement
      readonly importance: number
    }
  | { readonly verdict: typeof SelectionVerdict.Excluded; readonly candidate: Candidate; readonly group: string }
  | { readonly verdict: typeof SelectionVerdict.OutOfScope; readonly candidate: Candidate }

/** The judgements an answer gives, in the order of the answer, and the problems that make it malformed (none when it is usable). */
export interface ReadSelection<Candidate> {
  readonly judgements: readonly Judgement<Candidate>[]
  readonly problems: readonly string[]
}

/**
 * The judgements of `answer` for the candidates of the request, by reference. The answer is malformed when a reference is unknown, repeated
 * or missing, when a kept candidate has no topic of the criteria or no importance, or when an excluded one names no group of the criteria.
 */
export function readSelectionAnswer<Candidate>(
  answer: SelectionAnswer,
  candidates: ReadonlyMap<string, Candidate>,
  criteria: SearchCriteria
): ReadSelection<Candidate> {
  const judgements: Judgement<Candidate>[] = []
  const problems: string[] = []
  const judged = new Set<string>()
  for (const item of answer.items) {
    const candidate = candidates.get(item.ref)
    if (candidate === undefined) {
      problems.push(`the reference "${item.ref}" is not a candidate`)
    } else if (judged.has(item.ref)) {
      problems.push(`the candidate ${item.ref} is judged more than once`)
    } else {
      judged.add(item.ref)
      const judgement = judge(item, candidate, criteria)
      if (typeof judgement === 'string') {
        problems.push(`the candidate ${item.ref} ${judgement}`)
      } else {
        judgements.push(judgement)
      }
    }
  }
  for (const ref of candidates.keys()) {
    if (!judged.has(ref)) {
      problems.push(`the candidate ${ref} is not judged`)
    }
  }
  return { judgements, problems }
}

/** The judgement of one item, or what is wrong with it. */
function judge<Candidate>(
  item: SelectionAnswerItem,
  candidate: Candidate,
  criteria: SearchCriteria
): Judgement<Candidate> | string {
  switch (item.verdict) {
    case SelectionVerdict.Keep: {
      const placement = criteria.include.find(
        (topic) => topic.topicId === item.topicId && (topic.partId ?? null) === item.partId
      )
      if (placement === undefined) {
        return `is kept with no topic of the criteria`
      }
      if (item.importance === null) {
        return 'is kept with no importance'
      }
      return {
        verdict: SelectionVerdict.Keep,
        candidate,
        placement:
          placement.partId === undefined
            ? { topicId: placement.topicId }
            : { topicId: placement.topicId, partId: placement.partId },
        importance: item.importance
      }
    }
    case SelectionVerdict.Excluded: {
      const group = criteria.exclude.find((excluded) => excluded.group === item.excludedGroup)
      return group === undefined
        ? 'is excluded with no group of the criteria'
        : { verdict: SelectionVerdict.Excluded, candidate, group: group.group }
    }
    case SelectionVerdict.OutOfScope:
      return { verdict: SelectionVerdict.OutOfScope, candidate }
  }
}

/**
 * The schema of the answer to a selection of `refs` under `criteria`: the topics, the parts and the groups are listed in its JSON
 * schema, so the model is told them, and the references are not, so it does not grow with the candidates (I-14); an answer that `readSelectionAnswer` finds malformed does not parse (and is asked for once more).
 */
export function selectionAnswerSchema(
  candidates: ReadonlyMap<string, unknown>,
  criteria: SearchCriteria
): z.ZodType<SelectionAnswer> {
  return z
    .object({
      items: z.array(
        z.object({
          ref: z.string(),
          verdict: z.enum(SELECTION_VERDICTS),
          topicId: nullableOneOf(criteria.include.map((topic) => topic.topicId)),
          partId: nullableOneOf(
            criteria.include.flatMap((topic) => (topic.partId === undefined ? [] : [topic.partId]))
          ),
          importance: z.int().min(Importance.Lowest).max(Importance.Highest).nullable(),
          excludedGroup: nullableOneOf(criteria.exclude.map((excluded) => excluded.group))
        })
      )
    })
    .superRefine((answer, context) => {
      for (const problem of readSelectionAnswer(answer, candidates, criteria).problems) {
        context.addIssue({ code: 'custom', message: problem })
      }
    })
}

/** One of `values` or null; only null when there are no values, since an empty list of choices is no schema. */
function nullableOneOf(values: readonly string[]): z.ZodType<string | null> {
  const distinct = [...new Set(values)]
  return distinct.length === 0 ? z.null() : z.enum(distinct).nullable()
}
