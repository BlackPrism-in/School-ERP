import { describe, expect, it } from 'vitest'
import { attendanceSheet, feeSheet, moneyTicks, monthName, percentTicks, shortMonth, shortRupees } from './trends'

describe('the side of a chart', () => {
  it('writes amounts short, as India counts them', () => {
    expect([0, 500, 1000, 20000, 150000, 25000000].map(shortRupees)).toEqual(['₹0', '₹500', '₹1K', '₹20K', '₹1.5L', '₹2.5Cr'])
  })
  it('goes up in round steps, past the highest', () => {
    expect(moneyTicks(0)).toEqual([0])
    expect(moneyTicks(1)).toEqual([0, 1])
    expect(moneyTicks(500)).toEqual([0, 200, 400, 600])
    expect(moneyTicks(1000)).toEqual([0, 250, 500, 750, 1000])
    for (const n of [3, 47, 999, 12345, 760000]) {
      expect(moneyTicks(n).at(-1)).toBeGreaterThanOrEqual(n)
      expect(moneyTicks(n).length).toBeLessThanOrEqual(6)
    }
  })
  it('starts attendance near its lowest month', () => {
    expect(percentTicks([92.1, null, 88])).toEqual([80, 90, 100])
    expect(percentTicks([null])).toEqual([80, 90, 100])
    expect(percentTicks([72])).toEqual([70, 80, 90, 100])
    expect(percentTicks([45])).toEqual([40, 60, 80, 100])
    expect(percentTicks([0])).toEqual([0, 20, 40, 60, 80, 100])
  })
  it('names months', () => expect([monthName('2026-04'), shortMonth('2027-01')]).toEqual(['April 2026', 'Jan']))
})

it('copies to Excel as numbers that can be added up', () => {
  const fees = feeSheet('2026-27', { collected: '5', before: null, unpaid: null, months: [{ month: '2026-04', collected: '150.50', payments: 2, due: '200.00', paid: '150.50', unpaid: '49.50' }] })
  expect(fees.rows[3]).toEqual(['April 2026', 150.5, 2, 200, 150.5, 49.5])
  expect(fees.rows[fees.header! - 1]![0]).toBe('Month')
  const classes = attendanceSheet('2026-27', {
    percentage: 90, recent: null, low: { below: 75, students: 1, of: 30 },
    months: [{ month: '2026-04', percentage: 90, days: 20 }, { month: '2026-05', percentage: null, days: 0 }], classes: [{ sectionId: 'a', name: 'Class 1 A', percentage: 90, recent: null, low: 1, students: 30 }],
  })
  expect(classes.rows.slice(3)).toEqual([['Class 1 A', 90, null, 1, 30], [], ['Month', 'Attendance (%)', 'School days marked'], ['April 2026', 90, 20]])
})
