import { z } from 'zod'

import { eventAnswerSchema, readEventAnswer } from '../../../../src/application/deduplication/event-answer'

const candidates = new Map([
  ['n1', 'first'],
  ['n2', 'second'],
  ['n3', 'third']
])
const storedRefs = new Set(['s1', 's2'])

describe('readEventAnswer', () => {
  it('reads the events, each with its new candidates and its stored item', () => {
    const answer = {
      events: [
        { refs: ['n1', 'n3'], storedRef: null },
        { refs: ['n2'], storedRef: 's2' }
      ]
    }

    expect(readEventAnswer(answer, candidates, storedRefs)).toEqual({
      events: [
        { members: ['first', 'third'], storedRef: null },
        { members: ['second'], storedRef: 's2' }
      ],
      problems: []
    })
  })

  it('reads the text "null" for the stored item as none, as the model writes it at times', () => {
    const answer = { events: [{ refs: ['n1', 'n2', 'n3'], storedRef: 'null' }] }

    expect(readEventAnswer(answer, candidates, storedRefs)).toEqual({
      events: [{ members: ['first', 'second', 'third'], storedRef: null }],
      problems: []
    })
    expect(eventAnswerSchema(candidates, storedRefs).safeParse(answer).success).toBe(true)
  })

  it.each([
    [
      'an unknown reference',
      [{ refs: ['n1', 'n2', 'n3', 'n7'], storedRef: null }],
      ['the reference "n7" is not a new candidate']
    ],
    [
      'a candidate in two events',
      [
        { refs: ['n1', 'n2'], storedRef: null },
        { refs: ['n2', 'n3'], storedRef: null }
      ],
      ['the candidate n2 is in more than one event']
    ],
    ['a candidate in no event', [{ refs: ['n1', 'n2'], storedRef: null }], ['the candidate n3 is in no event']],
    [
      'an event with no new candidate',
      [
        { refs: ['n1', 'n2', 'n3'], storedRef: null },
        { refs: [], storedRef: 's1' }
      ],
      ['the event 2 names no new candidate']
    ],
    [
      'a stored reference not of the request',
      [{ refs: ['n1', 'n2', 'n3'], storedRef: 's9' }],
      ['the event 1 names "s9", which is no stored item of the request']
    ]
  ])('finds %s malformed', (_case, events, problems) => {
    expect(readEventAnswer({ events }, candidates, storedRefs).problems).toEqual(problems)
  })
})

describe('eventAnswerSchema', () => {
  it('parses a usable answer and refuses one malformed for the request, so the model is asked again', () => {
    const schema = eventAnswerSchema(candidates, storedRefs)

    expect(schema.safeParse({ events: [{ refs: ['n1', 'n2', 'n3'], storedRef: 's1' }] }).success).toBe(true)
    const malformed = schema.safeParse({ events: [{ refs: ['n1'], storedRef: null }] })
    expect(malformed.error?.issues.map((issue) => issue.message)).toEqual([
      'the candidate n2 is in no event',
      'the candidate n3 is in no event'
    ])
  })

  it('refuses a reference the request does not have, though the JSON schema does not list them', () => {
    const schema = eventAnswerSchema(candidates, storedRefs)

    expect(schema.safeParse({ events: [{ refs: ['n1', 'n2', 'n3'], storedRef: 's9' }] }).success).toBe(false)
    expect(schema.safeParse({ events: [{ refs: ['n1', 'n2', 'n3', 'n4'], storedRef: null }] }).success).toBe(false)
  })

  it('sends a JSON schema that does not grow with the candidates and the stored items (I-14)', () => {
    const refs = (prefix: string, count: number): string[] =>
      Array.from({ length: count }, (_none, index) => `${prefix}${String(index + 1)}`)
    const jsonSchema = (fresh: number, stored: number): unknown =>
      z.toJSONSchema(eventAnswerSchema(new Map(refs('n', fresh).map((ref) => [ref, ref])), new Set(refs('s', stored))))

    expect(jsonSchema(400, 500)).toEqual(jsonSchema(1, 1))
  })

  it('allows only a null stored reference when there are no stored items', () => {
    const schema = eventAnswerSchema(new Map([['n1', 'first']]), new Set())

    expect(schema.safeParse({ events: [{ refs: ['n1'], storedRef: null }] }).success).toBe(true)
    expect(schema.safeParse({ events: [{ refs: ['n1'], storedRef: 's1' }] }).success).toBe(false)
  })
})
