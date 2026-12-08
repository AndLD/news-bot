import { z } from 'zod'

import {
  readSelectionAnswer,
  type SelectionAnswerItem,
  selectionAnswerSchema
} from '../../../../src/application/selection/selection-answer'
import type { SearchCriteria } from '../../../../src/domain/search-criteria'
import { SelectionVerdict } from '../../../../src/domain/selection-verdict'

const criteria: SearchCriteria = {
  scope: 'Україна',
  include: [
    { topicId: 'economy', words: ['НБУ'], queries: ['запит'] },
    { topicId: 'local', partId: 'cities', words: ['Київрада'], queries: ['запит'] },
    { topicId: 'local', partId: 'systemic', words: ['вартість проїзду'], queries: ['запит'] }
  ],
  exclude: [{ group: 'Обстріли та тривоги', words: ['обстріл'] }]
}
const candidates = new Map([
  ['c1', 'first'],
  ['c2', 'second'],
  ['c3', 'third']
])

const keep = (ref: string, changes: Partial<SelectionAnswerItem> = {}): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.Keep,
  topicId: 'economy',
  partId: null,
  importance: 4,
  excludedGroup: null,
  ...changes
})
const excluded = (ref: string, group: string | null = 'Обстріли та тривоги'): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.Excluded,
  topicId: null,
  partId: null,
  importance: null,
  excludedGroup: group
})
const outOfScope = (ref: string): SelectionAnswerItem => ({
  ref,
  verdict: SelectionVerdict.OutOfScope,
  topicId: null,
  partId: null,
  importance: null,
  excludedGroup: null
})

describe('readSelectionAnswer', () => {
  it('reads a judgement of every candidate, with the placement of a kept one in the shape of the criteria', () => {
    const answer = {
      items: [keep('c1'), excluded('c2'), keep('c3', { topicId: 'local', partId: 'systemic', importance: 5 })]
    }

    expect(readSelectionAnswer(answer, candidates, criteria)).toEqual({
      judgements: [
        { verdict: SelectionVerdict.Keep, candidate: 'first', placement: { topicId: 'economy' }, importance: 4 },
        { verdict: SelectionVerdict.Excluded, candidate: 'second', group: 'Обстріли та тривоги' },
        {
          verdict: SelectionVerdict.Keep,
          candidate: 'third',
          placement: { topicId: 'local', partId: 'systemic' },
          importance: 5
        }
      ],
      problems: []
    })
  })

  it('reads a candidate out of scope', () => {
    const answer = { items: [outOfScope('c1'), outOfScope('c2'), outOfScope('c3')] }

    expect(readSelectionAnswer(answer, candidates, criteria).judgements).toContainEqual({
      verdict: SelectionVerdict.OutOfScope,
      candidate: 'second'
    })
  })

  it.each([
    ['an unknown reference', [keep('c1'), keep('c2'), keep('c3'), keep('c9')], 'the reference "c9" is not a candidate'],
    [
      'a repeated reference',
      [keep('c1'), keep('c2'), keep('c3'), excluded('c2')],
      'the candidate c2 is judged more than once'
    ],
    ['a missing reference', [keep('c1'), keep('c3')], 'the candidate c2 is not judged'],
    [
      'a kept candidate with a topic not in the criteria',
      [keep('c1', { topicId: 'weather' }), keep('c2'), keep('c3')],
      'the candidate c1 is kept with no topic of the criteria'
    ],
    [
      'a kept candidate with no part of a topic shown in parts',
      [keep('c1', { topicId: 'local' }), keep('c2'), keep('c3')],
      'the candidate c1 is kept with no topic of the criteria'
    ],
    [
      'a kept candidate with a part of a topic with no parts',
      [keep('c1', { partId: 'cities' }), keep('c2'), keep('c3')],
      'the candidate c1 is kept with no topic of the criteria'
    ],
    [
      'a kept candidate with no importance',
      [keep('c1', { importance: null }), keep('c2'), keep('c3')],
      'the candidate c1 is kept with no importance'
    ],
    [
      'an excluded candidate with no group',
      [keep('c1'), excluded('c2', null), keep('c3')],
      'the candidate c2 is excluded with no group of the criteria'
    ],
    [
      'an excluded candidate with a group not in the criteria',
      [keep('c1'), excluded('c2', 'Погода'), keep('c3')],
      'the candidate c2 is excluded with no group of the criteria'
    ]
  ])('finds %s malformed', (_case, items, problem) => {
    expect(readSelectionAnswer({ items }, candidates, criteria).problems).toEqual([problem])
  })
})

describe('selectionAnswerSchema', () => {
  const schema = selectionAnswerSchema(candidates, criteria)

  it('parses a usable answer', () => {
    const answer = { items: [keep('c1'), excluded('c2'), outOfScope('c3')] }

    expect(schema.parse(answer)).toEqual(answer)
  })

  it('does not parse an answer that is malformed for the request, so the model is asked again', () => {
    const result = schema.safeParse({ items: [keep('c1'), keep('c1'), keep('c3')] })

    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'the candidate c1 is judged more than once',
      'the candidate c2 is not judged'
    ])
  })

  it('does not parse an importance off the scale', () => {
    expect(schema.safeParse({ items: [keep('c1', { importance: 6 }), keep('c2'), keep('c3')] }).success).toBe(false)
  })

  it('tells the model the verdicts, the topics, the parts and the groups of the request', () => {
    const json = JSON.stringify(z.toJSONSchema(schema))

    for (const value of ['out_of_scope', 'economy', 'local', 'systemic', 'Обстріли та тривоги']) {
      expect(json).toContain(`"${value}"`)
    }
  })

  it('sends a JSON schema that does not grow with the candidates (I-14)', () => {
    const many = new Map(Array.from({ length: 400 }, (_none, index) => [`c${String(index + 1)}`, 'one']))

    expect(z.toJSONSchema(selectionAnswerSchema(many, criteria))).toEqual(z.toJSONSchema(schema))
  })

  it('allows only null for the parts and the groups when the criteria have none', () => {
    const plain = selectionAnswerSchema(new Map([['c1', 'first']]), {
      ...criteria,
      include: [{ topicId: 'economy', words: ['НБУ'], queries: ['запит'] }],
      exclude: []
    })

    expect(plain.safeParse({ items: [keep('c1')] }).success).toBe(true)
    expect(plain.safeParse({ items: [keep('c1', { partId: 'cities' })] }).success).toBe(false)
    expect(plain.safeParse({ items: [excluded('c1')] }).success).toBe(false)
  })
})
