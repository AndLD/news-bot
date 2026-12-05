import { z } from 'zod'

import { eventAnswerSchema, readEventAnswer } from '../../../../src/application/deduplication/event-answer'

const candidates = new Map([
  ['n1', 'first'],
  ['n2', 'second'],
  ['n3', 'third']
])
const storedIds = new Set(['stored-1', 'stored-2'])

describe('readEventAnswer', () => {
  it('reads the events, each with its new candidates and its stored item', () => {
    const answer = {
      events: [
        { refs: ['n1', 'n3'], storedId: null },
        { refs: ['n2'], storedId: 'stored-2' }
      ]
    }

    expect(readEventAnswer(answer, candidates, storedIds)).toEqual({
      events: [
        { members: ['first', 'third'], storedId: null },
        { members: ['second'], storedId: 'stored-2' }
      ],
      problems: []
    })
  })

  it.each([
    [
      'an unknown reference',
      [{ refs: ['n1', 'n2', 'n3', 'n7'], storedId: null }],
      ['the reference "n7" is not a new candidate']
    ],
    [
      'a candidate in two events',
      [
        { refs: ['n1', 'n2'], storedId: null },
        { refs: ['n2', 'n3'], storedId: null }
      ],
      ['the candidate n2 is in more than one event']
    ],
    ['a candidate in no event', [{ refs: ['n1', 'n2'], storedId: null }], ['the candidate n3 is in no event']],
    [
      'an event with no new candidate',
      [
        { refs: ['n1', 'n2', 'n3'], storedId: null },
        { refs: [], storedId: 'stored-1' }
      ],
      ['the event 2 names no new candidate']
    ],
    [
      'a stored id not of the request',
      [{ refs: ['n1', 'n2', 'n3'], storedId: 'stored-9' }],
      ['the event 1 names "stored-9", which is no stored item of the request']
    ]
  ])('finds %s malformed', (_case, events, problems) => {
    expect(readEventAnswer({ events }, candidates, storedIds).problems).toEqual(problems)
  })
})

describe('eventAnswerSchema', () => {
  it('parses a usable answer and refuses one malformed for the request, so the model is asked again', () => {
    const schema = eventAnswerSchema(candidates, storedIds)

    expect(schema.safeParse({ events: [{ refs: ['n1', 'n2', 'n3'], storedId: 'stored-1' }] }).success).toBe(true)
    const malformed = schema.safeParse({ events: [{ refs: ['n1'], storedId: null }] })
    expect(malformed.error?.issues.map((issue) => issue.message)).toEqual([
      'the candidate n2 is in no event',
      'the candidate n3 is in no event'
    ])
  })

  it('tells the model the references and the stored ids of the request', () => {
    const json = JSON.stringify(z.toJSONSchema(eventAnswerSchema(candidates, storedIds)))

    for (const value of ['n1', 'n3', 'stored-1', 'stored-2']) {
      expect(json).toContain(`"${value}"`)
    }
  })

  it('allows only a null stored id when there are no stored items', () => {
    const schema = eventAnswerSchema(new Map([['n1', 'first']]), new Set())

    expect(schema.safeParse({ events: [{ refs: ['n1'], storedId: null }] }).success).toBe(true)
    expect(schema.safeParse({ events: [{ refs: ['n1'], storedId: 'stored-1' }] }).success).toBe(false)
  })
})
