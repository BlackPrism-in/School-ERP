import { describe, expect, it } from 'vitest'
import type { GovernmentField, GovernmentStudent } from '../api/types'
import { isoDay, readStudentSheet, studentSheet } from './government'
import { readWorkbook, writeWorkbook } from './xlsx'

const fields: GovernmentField[] = [
  { key: 'admissionNo', label: 'Admission number', ref: '4.2.1', group: 'student', editable: false },
  { key: 'pen', label: 'PEN', group: 'student', editable: true },
  { key: 'motherName', label: 'Mother’s name', ref: '4.1.4', group: 'family', editable: true },
  { key: 'category', label: 'Social category', ref: '4.1.13', group: 'student', editable: true, choices: [[1, 'General'], [4, 'OBC']] },
]
const student = (admissionNo: string, cells: object): GovernmentStudent => ({ id: admissionNo, name: 'A', className: '9', sectionName: 'A', missing: [], locked: [], cells: { admissionNo, ...cells } })

describe('the government sheet', () => {
  it('comes back from Excel as it went out', () => {
    const sheets = readWorkbook(writeWorkbook(studentSheet(fields, [student('001', { pen: '01234567890', category: '4-OBC' }), student('002', {})])))
    expect(sheets.map((s) => s.name)).toEqual(['Students', 'Answers'])
    expect(sheets[0]!.lines[0]!.cells).toEqual(['Admission number (4.2.1)', 'PEN', 'Mother’s name (4.1.4)', 'Social category (4.1.13)'])
    expect(sheets[1]!.lines.map((l) => l.cells)).toEqual([['1-General'], ['4-OBC']])
    expect(readStudentSheet(fields, sheets)!.rows).toEqual([
      { _line: 2, admissionNo: '001', pen: '01234567890', category: '4-OBC' },
      { _line: 3, admissionNo: '002' },
    ])
  })

  it('finds its columns in any order, under a title, and ignores others', () => {
    const lines = [{ line: 1, cells: ['My school'] }, { line: 3, cells: ['Notes', 'MOTHER\'S NAME', 'Admission Number'] }, { line: 4, cells: ['x', 'Mita', '7'] }, { line: 9, cells: ['only a note'] }]
    expect(readStudentSheet(fields, [{ name: 'Other', lines: [{ line: 1, cells: ['a'] }] }, { name: 'S', lines }])).toMatchObject({ header: 1, rows: [{ _line: 4, motherName: 'Mita', admissionNo: '7' }] })
    expect(readStudentSheet(fields, [{ name: 'S', lines: [{ line: 1, cells: ['Name'] }] }])).toBeNull()
  })

  it('turns a day around for the date box', () => {
    expect(isoDay('05/03/2011')).toBe('2011-03-05')
    expect(isoDay('')).toBe('')
  })
})
