import { describe, expect, it } from 'vitest'
import * as sheet from './sheet-import'
import { withProblems } from './sheet-import'
import { FIELDS, toStudents } from './student-import'
import type { Line } from './xlsx'

const findHeader = (list: Line[]) => sheet.findHeader(list, FIELDS)
const guessColumns = (header: string[]) => sheet.guessColumns(header, FIELDS)

const lines = (...rows: string[][]) => rows.map((cells, i) => ({ line: i + 1, cells })).filter((l) => l.cells.length)

describe('a school’s own list', () => {
  const list = lines(
    ['Green Valley School'],
    [],
    ['Sl. No.', 'Adm. No.', "Student's Name", 'D.O.B.', 'Class', 'Sec.', "Father's Name", 'Mobile No.'],
    ['1', '001', 'Asha Roy', '2014-07-15', '6', 'A', 'Ravi Roy', '9800000001'],
    [],
    ['2', '002', 'Bina Das', '', '6', 'B', '', ''],
    ['3'],
  )

  it('finds the column names below the title, and what each one is', () => {
    const at = findHeader(list)
    expect(list[at]!.line).toBe(3)
    expect(guessColumns(list[at]!.cells)).toEqual({ admissionNo: 1, firstName: 2, dateOfBirth: 3, className: 4, sectionName: 5, guardianName: 6, guardianPhone: 7 })
  })

  it('keeps each student’s row number, and knows a father by the column', () => {
    const at = findHeader(list)
    expect(toStudents(list, at, guessColumns(list[at]!.cells))).toEqual([
      { _line: 4, admissionNo: '001', firstName: 'Asha Roy', dateOfBirth: '2014-07-15', className: '6', sectionName: 'A', guardianName: 'Ravi Roy', guardianPhone: '9800000001', guardianRelation: 'father' },
      { _line: 6, admissionNo: '002', firstName: 'Bina Das', className: '6', sectionName: 'B' },
    ])
  })

  it('knows its own empty sheet, and the old column names', () => {
    expect(Object.keys(guessColumns(FIELDS.map((f) => f.label)))).toEqual(FIELDS.map((f) => f.key))
    expect(Object.keys(guessColumns(FIELDS.map((f) => f.key)))).toHaveLength(FIELDS.length)
  })

  it('hands the file back with the problems beside the rows, twice over', () => {
    const at = findHeader(list)
    const once = withProblems(list, at, [{ row: 6, field: 'a', message: 'No date.' }, { row: 6, field: 'b', message: 'No phone.' }])
    expect(once.header).toBe(3)
    expect(once.rows[2]!.slice(0, 3)).toEqual(['Problem', 'Sl. No.', 'Adm. No.'])
    expect(once.rows[3]![0]).toBe('')
    expect(once.rows[5]!.slice(0, 2)).toEqual(['No date. No phone.', '2'])
    const again = once.rows.map((cells, i) => ({ line: i + 1, cells: cells.map((c) => String(c ?? '')) })).filter((l) => l.cells.some(Boolean))
    expect(findHeader(again)).toBe(1)
    expect(withProblems(again, 1, []).rows[5]!.slice(0, 2)).toEqual(['', '2'])
  })
})
