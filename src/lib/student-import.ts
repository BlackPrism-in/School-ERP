import type { Cell, Line } from './xlsx'

export type Field = { key: string; label: string; example: string; names: string[]; required?: boolean }

/** What the school's own columns may be called, the likeliest first. */
export const FIELDS: Field[] = [
  { key: 'admissionNo', label: 'Admission number', example: '001', required: true, names: ['admission number', 'admission no', 'admission', 'adm no', 'admn no', 'adm number', 'gr no', 'student id', 'reg no', 'registration no', 'registration number'] },
  { key: 'firstName', label: 'First name', example: 'Asha', required: true, names: ['first name', 'given name', 'student name', 'students name', 'name of student', 'name of the student', 'student', 'full name', 'name'] },
  { key: 'lastName', label: 'Last name', example: 'Roy', names: ['last name', 'surname', 'family name', 'title'] },
  { key: 'dateOfBirth', label: 'Date of birth', example: '15/07/2014', names: ['date of birth', 'dob', 'birth date', 'd o b'] },
  { key: 'gender', label: 'Boy or girl', example: 'Girl', names: ['boy or girl', 'gender', 'sex'] },
  { key: 'className', label: 'Class', example: '6', names: ['class', 'class name', 'grade', 'standard', 'std', 'class and section', 'class section'] },
  { key: 'sectionName', label: 'Section', example: 'A', names: ['section', 'section name', 'sec', 'division', 'div'] },
  { key: 'rollNo', label: 'Roll number', example: '12', names: ['roll number', 'roll no', 'roll', 'class roll', 'class roll no'] },
  { key: 'guardianName', label: 'Parent’s name', example: 'Ravi Roy', names: ['parents name', 'parent name', 'guardian name', 'guardians name', 'fathers name', 'father name', 'father', 'mothers name', 'mother name', 'mother', 'parent', 'guardian'] },
  { key: 'guardianPhone', label: 'Parent’s mobile', example: '98XXXXXXXX', names: ['parents mobile', 'parent mobile', 'guardian phone', 'parent phone', 'guardian mobile', 'fathers mobile', 'father mobile', 'fathers phone', 'whatsapp number', 'whatsapp no', 'whatsapp', 'mobile number', 'mobile no', 'mobile', 'phone number', 'phone no', 'phone', 'contact number', 'contact no', 'contact', 'mothers mobile', 'mother mobile'] },
  { key: 'guardianRelation', label: 'Father, mother or other', example: 'Father', names: ['father mother or other', 'guardian relation', 'relation', 'relationship'] },
]

/** Which column of the file holds each field, or none. */
export type Columns = Record<string, number | undefined>

const tidy = (h: string) => h.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

export function guessColumns(header: string[]): Columns {
  const heads = header.map(tidy)
  const columns: Columns = {}
  for (const f of FIELDS) {
    const at = f.names.map((n) => heads.indexOf(n)).find((i) => i >= 0)
    if (at !== undefined) columns[f.key] = at
  }
  return columns
}

/** The row with the column names: a school's file often starts with its own name. */
export function findHeader(lines: Line[]): number {
  const score = (l: Line) => Object.values(guessColumns(l.cells)).length
  let best = 0
  lines.slice(0, 15).forEach((l, i) => { if (score(l) > score(lines[best]!)) best = i })
  return best
}

export function toStudents(lines: Line[], headerAt: number, columns: Columns): Record<string, unknown>[] {
  const head = tidy(lines[headerAt]?.cells[columns.guardianName ?? -1] ?? '')
  const relation = head.startsWith('father') ? 'father' : head.startsWith('mother') ? 'mother' : undefined
  const used = Object.entries(columns).filter((e): e is [string, number] => e[1] !== undefined)
  return lines.slice(headerAt + 1).flatMap((l) => {
    const row: Record<string, unknown> = {}
    for (const [key, at] of used) if (l.cells[at]) row[key] = l.cells[at]
    if (!Object.keys(row).length) return []
    if (relation && row.guardianName && !row.guardianRelation) row.guardianRelation = relation
    return [{ ...row, _line: l.line }]
  })
}

/** Their own file again, each row where it was, with what is wrong in front. */
export function withProblems(lines: Line[], headerAt: number, problems: { row: number; field: string; message: string }[]): { rows: Cell[][]; header: number } {
  const wrong = new Map<number, string[]>()
  for (const p of problems) wrong.set(p.row, [...(wrong.get(p.row) ?? []), p.message])
  const header = lines[headerAt]!.line
  const rows: Cell[][] = Array.from({ length: lines.at(-1)!.line }, () => [])
  for (const l of lines) {
    // Fixed and chosen again, the file must not show the old problems beside the new.
    const again = lines[headerAt]!.cells[0] === 'Problem'
    rows[l.line - 1] = [l.line === header ? 'Problem' : (wrong.get(l.line) ?? []).join(' '), ...(again ? l.cells.slice(1) : l.cells)]
  }
  return { rows, header }
}
