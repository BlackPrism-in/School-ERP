import { describe, expect, it } from 'vitest'
import { daysOf, otherMonth, shownMark, tidy, toSave, type Draft } from './staff-attendance'
import type { StaffDay, StaffMark } from '../api/types'

const row = (over: Partial<StaffMark> = {}): StaffMark => ({
  staffId: 'a', name: 'Asha', employeeNo: 'T1', designation: null, status: null, checkIn: null, checkOut: null, note: null, markedBy: null, onLeave: false, needsReason: false, ...over,
})
const day = (...data: StaffMark[]): StaffDay => ({ date: '2027-01-04', today: '2027-01-04', holiday: null, editWindowHours: 48, data })
const draft = (over: Partial<Draft>): Draft => ({ status: null, checkIn: null, checkOut: null, note: null, ...over })

describe('the staff register', () => {
  it('fills in approved leave, which still has to be saved', () => {
    expect(shownMark(row({ onLeave: true }), undefined).status).toBe('leave')
    expect(toSave(day(row({ onLeave: true })), {}).map((c) => c.entry.status)).toEqual(['leave'])
  })
  it('lets the office say they came in all the same', () => {
    expect(toSave(day(row({ onLeave: true })), { a: draft({ status: 'present' }) })[0]!.entry.status).toBe('present')
    expect(toSave(day(row({ onLeave: true })), { a: draft({}) })).toEqual([])
  })
  it('sends only what changed', () => {
    const saved = row({ status: 'late', checkIn: '09:40' })
    expect(toSave(day(saved), {})).toEqual([])
    expect(toSave(day(saved), { a: draft({ status: 'late', checkIn: '09:40', note: '  ' }) })).toEqual([])
    expect(toSave(day(saved), { a: draft({ status: 'late', checkIn: '09:50' }) })).toHaveLength(1)
    expect(toSave(day(saved), { a: draft({}) })[0]!.entry.status).toBeNull()
  })
  it('drops times that no longer fit the mark', () => {
    expect(tidy(draft({ status: 'absent', checkIn: '09:40', checkOut: '12:00', note: 'Sick' }))).toEqual(draft({ status: 'absent', note: 'Sick' }))
    expect(tidy(draft({ status: 'late', checkIn: '09:40', checkOut: '12:00' })).checkOut).toBeNull()
  })
})

describe('months', () => {
  it('step over a new year, and know their days', () => {
    expect(otherMonth('2027-01', -1)).toBe('2026-12')
    expect(otherMonth('2026-12', 1)).toBe('2027-01')
    expect(daysOf('2028-02')).toHaveLength(29)
    expect(daysOf('2027-01')[30]).toBe('2027-01-31')
  })
})
