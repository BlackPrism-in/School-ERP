import type { GovernmentField, GovernmentStudent } from '../api/types'
import type { Line, NewSheet, Sheet } from './xlsx'

/** "Mother tongue (4.1.12)": the number is the question's on the UDISE+ form. */
const heading = (f: GovernmentField) => (f.ref ? `${f.label} (${f.ref})` : f.label)
const tidy = (h: string) => h.replace(/\([^)]*\)\s*$/, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
export const answers = (f: GovernmentField) => (f.choices ?? []).map(([code, label]) => `${code}-${label}`)

export function studentSheet(fields: GovernmentField[], students: GovernmentStudent[]): NewSheet {
  return {
    name: 'Students',
    header: 1,
    rows: [fields.map(heading), ...students.map((s) => fields.map((f) => s.cells[f.key] ?? ''))],
    widths: fields.map((f) => (f.key === 'address' ? 34 : Math.min(30, Math.max(12, heading(f).length + 2)))),
    lists: Object.fromEntries(fields.flatMap((f, i) => (f.choices && f.editable ? [[i, answers(f)]] : []))),
  }
}

/** The filled-in sheet as rows for the server, each with the number Excel shows beside it. */
export function readStudentSheet(fields: GovernmentField[], sheets: Sheet[]): { lines: Line[]; header: number; rows: Record<string, unknown>[] } | null {
  const names = new Map(fields.map((f) => [tidy(f.label), f.key]))
  for (const { lines } of sheets) {
    const header = lines.slice(0, 15).findIndex((l) => l.cells.some((c) => names.get(tidy(c)) === 'admissionNo'))
    if (header < 0) continue
    const keys = lines[header]!.cells.map((c) => names.get(tidy(c)))
    const rows = lines.slice(header + 1).map((l) => {
      const row: Record<string, unknown> = { _line: l.line }
      l.cells.forEach((text, i) => { if (keys[i] && text) row[keys[i]!] = text })
      return row
    }).filter((r) => Object.keys(r).length > 1)
    return { lines, header, rows }
  }
  return null
}

/** A plain list to keep or type from, every cell as words so numbers keep their zeros. */
export const listSheet = (name: string, columns: string[], rows: string[][]): NewSheet => ({
  name,
  header: 1,
  rows: [columns, ...rows],
  widths: columns.map((c, i) => Math.min(60, Math.max(c.length + 2, ...rows.map((r) => (r[i] ?? '').length + 2)))),
})

export const isoDay = (dayFirst: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(dayFirst) ? dayFirst.split('/').reverse().join('-') : '')
