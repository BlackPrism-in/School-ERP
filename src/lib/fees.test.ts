import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import { addMonths, localPhone, monthsApart, paise } from './fees'

describe('fee helpers', () => {
  it('spaces payments by calendar month, minding short ones', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2027-11-10', 3)).toBe('2028-02-10')
    expect([1, 2, 3, 4, 5, 12].map(monthsApart)).toEqual([12, 6, 4, 3, 2, 1])
  })
  it('adds money in paise', () => {
    expect(paise('0.1') + paise('0.2')).toBe(30)
    expect(paise('1250.55')).toBe(125055)
  })
  it('writes an Indian number the way people read it', () => {
    expect(localPhone('+919800000177')).toBe('98000 00177')
    expect(localPhone('0353 123')).toBe('0353 123')
  })
})

it('a name can never be a formula in Excel', () => {
  const csv = toCsv([['=HYPERLINK("x")', '+91 1', '-5.50', 'অমল "Babu"', null]])
  expect(csv).toBe('\uFEFF"\'=HYPERLINK(""x"")","\'+91 1","-5.50","অমল ""Babu""",""')
})
