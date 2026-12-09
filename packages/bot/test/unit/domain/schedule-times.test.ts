import { areScheduleTimes, parseScheduleTimes } from '../../../src/domain/schedule-times'

describe('the times of the schedule an administrator writes', () => {
  it('reads one time of day', () => {
    expect(parseScheduleTimes('07:00')).toEqual({ valid: true, times: ['07:00'] })
  })

  it('reads times separated by commas, with spaces, once each and in the order of the day', () => {
    expect(parseScheduleTimes(' 16:00, 07:00 ,16:00,')).toEqual({ valid: true, times: ['07:00', '16:00'] })
  })

  it('names the first part that is not a time of day', () => {
    expect(parseScheduleTimes('07:00,25:00,7:5')).toEqual({ valid: false, wrong: '25:00' })
    expect(parseScheduleTimes('7:00')).toEqual({ valid: false, wrong: '7:00' })
    expect(parseScheduleTimes('07:60')).toEqual({ valid: false, wrong: '07:60' })
    expect(parseScheduleTimes('07:00 16:00')).toEqual({ valid: false, wrong: '07:00 16:00' })
  })

  it('takes no times at all as wrong, with an empty part', () => {
    expect(parseScheduleTimes(' , ,')).toEqual({ valid: false, wrong: '' })
    expect(parseScheduleTimes('')).toEqual({ valid: false, wrong: '' })
  })
})

describe('the stored times the schedule can arm', () => {
  it('are a non-empty list of times of day', () => {
    expect(areScheduleTimes(['07:00', '23:59'])).toBe(true)
  })

  it.each([[undefined], [[]], ['07:00'], [['07:00', 7]], [['24:00']]])('are not %p', (value) => {
    expect(areScheduleTimes(value)).toBe(false)
  })
})
