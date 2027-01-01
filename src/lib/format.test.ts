import { describe, expect, it } from 'vitest'
import { clock, dueLabel, isMobile, rupees, weekdayOf } from './format'

describe('display helpers', () => {
  it('writes rupees with Indian grouping and paise only when there are any', () => {
    expect(rupees('125000.00')).toBe('₹1,25,000')
    expect(rupees('99.5')).toBe('₹99.50')
  })

  it('names due dates from the school day, not the browser clock', () => {
    expect(dueLabel('2027-01-04', '2027-01-04')).toBe('Due today')
    expect(dueLabel('2027-01-05', '2027-01-04')).toBe('Due tomorrow')
    expect(dueLabel('2027-01-01', '2027-01-04')).toMatch(/^Was due /)
  })

  it('counts weekdays from Monday, as the timetable does', () => {
    expect(weekdayOf('2027-01-04')).toBe(1)
    expect(weekdayOf('2027-01-03')).toBe(7)
  })

  it('reads times and mobile numbers', () => {
    expect(clock('00:05:00')).toBe('12:05 am')
    expect(clock('13:30')).toBe('1:30 pm')
    expect(isMobile('+91 98765 43210')).toBe(true)
    expect(isMobile('12345')).toBe(false)
  })
})
