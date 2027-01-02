import { describe, expect, it } from 'vitest'
import { DUES_FIELDS, feeKey, PLAN_FIELDS, toPlanRow } from './fee-import'
import { feeColumns, findHeader, guessColumns, toRows } from './sheet-import'

const lines = (...rows: string[][]) => rows.map((cells, i) => ({ line: i + 1, cells })).filter((l) => l.cells.length)

describe('the school’s own lists', () => {
  it('finds who owes what', () => {
    const list = lines(['Dues as on 31 March'], ['Sl', 'Adm. No.', 'Name', 'Class', 'Balance'], ['1', '001', 'Asha Roy', '6', '2500'], ['', '', 'Total', '', '2500'])
    const at = findHeader(list, DUES_FIELDS)
    expect(at).toBe(1)
    expect(toRows(list, at, guessColumns(list[at]!.cells, DUES_FIELDS))).toEqual([
      { _line: 3, admissionNo: '001', name: 'Asha Roy', amount: '2500' }, { _line: 4, name: 'Total', amount: '2500' },
    ])
  })

  it('tells the fees in a chart from its other columns', () => {
    const list = lines(['Sl. No.', 'Class', 'Students', 'Tuition', 'Exam fee', 'Note', 'Grand Total'], ['1', 'VI', '40', '₹1,200/-', '', 'New', '1500'], ['2', 'VII', '38', '1300', '300', '', '1600'])
    const columns = guessColumns(list[0]!.cells, PLAN_FIELDS)
    expect(feeColumns(list, 0, columns)).toEqual([
      { at: 0, name: 'Sl. No.', likely: false }, { at: 2, name: 'Students', likely: false },
      { at: 3, name: 'Tuition', likely: true }, { at: 4, name: 'Exam fee', likely: true }, { at: 6, name: 'Grand Total', likely: false },
    ])
    expect(toPlanRow(toRows(list, 0, { ...columns, [feeKey('Tuition')]: 3, [feeKey('Exam fee')]: 4 })[0]!)).toEqual({ _line: 2, className: 'VI', fees: { Tuition: '₹1,200/-' } })
  })

  it('knows its own empty sheets', () => {
    for (const fields of [DUES_FIELDS, PLAN_FIELDS]) expect(Object.keys(guessColumns(fields.map((f) => f.label), fields))).toEqual(fields.map((f) => f.key))
  })
})
