import { fillPrompt, PartOfDay, partOfDayOf } from '../../../../src/writing/domain/prompt-context.js'

describe('partOfDayOf', () => {
  it.each([
    ['2026-12-09T02:59:00Z', PartOfDay.Night],
    ['2026-12-09T03:00:00Z', PartOfDay.Morning],
    ['2026-12-09T09:59:00Z', PartOfDay.Morning],
    ['2026-12-09T10:00:00Z', PartOfDay.Day],
    ['2026-12-09T15:00:00Z', PartOfDay.Evening],
    ['2026-12-09T20:00:00Z', PartOfDay.Night],
    ['2026-12-09T22:30:00Z', PartOfDay.Night],
    // Summer time: 05:00 in Kyiv is 02:00 UTC
    ['2027-06-09T02:00:00Z', PartOfDay.Morning]
  ])('places %s in Kyiv time as %s', (at, expected) => {
    expect(partOfDayOf(new Date(at))).toBe(expected)
  })
})

describe('fillPrompt', () => {
  it('fills the date, the weekday, the time and the part of the day of the post in Kyiv time, each time it is named', () => {
    const prompt = 'Сьогодні {weekday}, {date}, {time}: {partOfDay}. Ще раз: {partOfDay}.'

    // 22:30 UTC on Tuesday the 1st is 00:30 on Wednesday the 2nd in Kyiv
    expect(fillPrompt(prompt, new Date('2026-12-01T22:30:00Z'))).toBe(
      'Сьогодні Середа, 2 грудня, 00:30: ніч. Ще раз: ніч.'
    )
  })

  it('leaves a prompt without placeholders as it is', () => {
    expect(fillPrompt('Напиши добрі слова.', new Date('2026-12-02T05:00:00Z'))).toBe('Напиши добрі слова.')
  })
})
