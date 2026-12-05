import { languageCheckInstruction } from '../../../src/application/prompts'

describe('languageCheckInstruction', () => {
  it('names the letters and holds the notes of the rules', () => {
    const instruction = languageCheckInstruction({
      nonUkrainianLetters: ['ы', 'ё'],
      notes: ['Keep quotes as they are.']
    })
    expect(instruction).toContain('(ы, ё)')
    expect(instruction).toContain('Keep quotes as they are.')
  })

  it('has no extra sentence when the rules have no notes', () => {
    expect(languageCheckInstruction({ nonUkrainianLetters: ['ы'], notes: [] })).not.toContain('  ')
  })
})
