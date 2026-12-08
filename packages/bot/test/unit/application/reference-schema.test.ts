import { z } from 'zod'

import { languageCheckAnswerSchema } from '../../../src/application/language/language-check-answer'
import { referenceSchema } from '../../../src/application/reference-schema'
import { writingAnswerSchema } from '../../../src/application/writing/writing-answer'

const refs = Array.from({ length: 400 }, (_none, index) => `t${String(index + 1)}`)

describe('referenceSchema', () => {
  it('parses a reference of the request and refuses any other', () => {
    const schema = referenceSchema(['t1', 't2'])

    expect(schema.parse('t2')).toBe('t2')
    expect(schema.safeParse('t3').error?.issues.map((issue) => issue.message)).toEqual([
      'the reference is not one of the request'
    ])
  })

  it.each([
    ['the language check', languageCheckAnswerSchema],
    ['the writing', writingAnswerSchema]
  ])('keeps the JSON schema of %s from growing with the references (I-14)', (_name, schemaOf) => {
    expect(z.toJSONSchema(schemaOf(refs))).toEqual(z.toJSONSchema(schemaOf(['t1'])))
  })
})
