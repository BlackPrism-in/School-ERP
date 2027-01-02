import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import { addMonths, effectText, localPhone, offText, monthsApart, paise, amountInWords } from './fees'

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
  it('says what a change does to bills before it is saved', () => {
    expect(effectText({ bills: 2, before: '2400.00', after: '2160.00', paidBills: 1 }))
      .toBe('2 unpaid bills will change: ₹2,400 in all becomes ₹2,160. 1 bill with money paid on it stays as it is.')
    expect(effectText({ bills: 1, before: '500.00', after: '500.00', paidBills: 0 })).toBe('1 unpaid bill will change. The total stays the same.')
    expect(effectText({ bills: 0, before: '0.00', after: '0.00', paidBills: 2 })).toBe('No bill changes. 2 bills with money paid on them stay as they are.')
    expect([offText({ type: 'percent', value: '10.00' }), offText({ type: 'fixed', value: '2000.00' })]).toEqual(['10% off', '₹2,000 off for the year'])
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

describe('amountInWords', () => {
  it('counts in lakh and crore, with paise', () => {
    expect(amountInWords('10.00')).toBe('Ten rupees only')
    expect(amountInWords('1')).toBe('One rupee only')
    expect(amountInWords('1250.50')).toBe('One thousand two hundred fifty rupees and fifty paise only')
    expect(amountInWords('0.05')).toBe('Five paise only')
    expect(amountInWords('120000')).toBe('One lakh twenty thousand rupees only')
    expect(amountInWords('9999999999.99')).toBe(
      'Nine hundred ninety-nine crore ninety-nine lakh ninety-nine thousand nine hundred ninety-nine rupees and ninety-nine paise only',
    )
  })
})
