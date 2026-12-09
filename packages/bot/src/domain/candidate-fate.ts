/** What became of a candidate of a search run (issue I-11): the stage that judged it last. */
export const CandidateFate = {
  /** No stage judged it: the run failed before the links were matched. */
  Found: 'found',
  /** Dropped because another candidate of the run, or a stored news item, has its link. */
  SameLink: 'sameLink',
  /** About an excluding topic. */
  Excluded: 'excluded',
  /** Outside the scope, or about none of the topics to include. */
  OutOfScope: 'outOfScope',
  /** The selection's answer gave no judgement of it (I-29), so it was not taken. */
  Unjudged: 'unjudged',
  /** Kept by the selection, and the run failed before the deduplication by event judged it. */
  Kept: 'kept',
  /** Kept by the selection, and dropped as an event that another candidate or a stored news item reports. */
  SameEvent: 'sameEvent',
  /** Stored as a news item of the run. */
  Taken: 'taken'
} as const

export type CandidateFate = (typeof CandidateFate)[keyof typeof CandidateFate]

/** The fates of a candidate the selection kept: it has the topic and the importance the model gave. */
export const KEPT_FATES: readonly CandidateFate[] = [CandidateFate.Kept, CandidateFate.SameEvent, CandidateFate.Taken]
