import { describe, expect, it } from 'vitest'
import { marksRows, readMarks, sheetTitle, type MarkDraft, type Paper } from './marks-sheet'

const paper: Paper = {
  title: sheetTitle('Half-yearly', 'Mathematics', 'Class 6 A'),
  maxima: { theory: 80, practical: 20 },
  students: [
    { enrolmentId: 'a', rollNo: '1', name: 'Asha Roy', admissionNo: '001' },
    { enrolmentId: 'b', rollNo: '2', name: 'Bina Das', admissionNo: '002' },
    { enrolmentId: 'c', rollNo: '10', name: 'Chandan Sen', admissionNo: '003' },
  ],
}
const theoryOnly = { ...paper, maxima: { theory: 50, practical: 0 } }
const lines = (...rows: (string | number | null)[][]) => rows.map((cells, i) => ({ line: i + 1, cells: cells.map((c) => String(c ?? '')) }))
const mark = (theory: string, practical = '', absent = false): MarkDraft => ({ theory, practical, absent })

describe('marks from a sheet', () => {
  it('fills the class in from the sheet it gave out', () => {
    const { rows, header } = marksRows(paper, { a: mark('70', '18'), b: mark('', '', true) })
    expect(rows[header - 1]).toEqual(['Admission number', 'Roll', 'Student', 'Theory (out of 80)', 'Practical (out of 20)'])
    expect(readMarks(lines(...rows), paper, {})).toEqual({ marks: { a: mark('70', '18'), b: mark('', '', true) }, problems: [] })
  })

  it('refuses a sheet made for another subject or class', () => {
    const { rows } = marksRows({ ...paper, title: sheetTitle('Half-yearly', 'Science', 'Class 6 B') }, {})
    expect(() => readMarks(lines(...rows), paper, {})).toThrow('This sheet is for Half-yearly, Science, Class 6 B. You have Half-yearly, Mathematics, Class 6 A open.')
  })

  it('reads the teacher’s own list: rolls with zeros, AB, decimals, Bengali digits', () => {
    const got = readMarks(lines(['Unit test'], ['Roll No.', 'Name', 'Marks', 'Total'], ['01', 'Asha', '৪৫.৫', '45.5'], ['2', '', 'AB', ''], ['10', 'Sen Chandan', '-', '']), theoryOnly, {})
    expect(got).toEqual({ marks: { a: mark('45.5'), b: mark('', '', true) }, problems: [] })
  })

  it('leaves out every row it can’t be sure of, and says why', () => {
    const got = readMarks(lines(
      ['Roll', 'Student', 'Theory', 'Practical', 'Absent'],
      ['1', 'Bina Das', '70', '', ''], // one column sorted without the others
      ['2', 'Bina Das', '90', '', ''],
      ['2', 'Bina Das', '60', '', ''],
      ['10', 'Chandan Sen', '60', '', 'yes'],
      ['11', 'New Boy', '60', '', ''],
      ['', 'Average', '61', '', ''],
      ['', '', '', '', ''],
    ), paper, {})
    expect(got.marks).toEqual({})
    expect(got.problems.map((p) => p.message)).toEqual([
      'Roll 1 is Asha Roy here, not Bina Das.',
      'Bina Das: 90 is more than theory is out of, 80.',
      'Bina Das is already on row 3.',
      'Chandan Sen is absent and has marks too. Keep one.',
      'New Boy is not in this class.',
      'Average is not in this class.',
    ])
  })

  it('keeps what an empty cell does not mention', () => {
    const got = readMarks(lines(['Roll', 'Practical'], ['1', '15'], ['2', '']), paper, { a: mark('70', '3'), b: mark('50') })
    expect(got.marks).toEqual({ a: mark('70', '15') })
  })

  it('asks for a column it can use', () => {
    expect(() => readMarks(lines(['Name', 'Grade'], ['Asha', 'B']), paper, {})).toThrow('No marks found')
  })
})
