import type { Cell, Line } from './xlsx'

/** Any list a school keeps in Excel: finding its columns, and handing back what is wrong. */

export type Field = { key: string; label: string; example: string; names: string[]; required?: boolean }

/** Which column of the file holds each field, or none. */
export type Columns = Record<string, number | undefined>
export type Problem = { row: number; field: string; message: string }
export type SheetRow = Record<string, unknown>

const tidy = (h: string) => h.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

export function guessColumns(header: string[], fields: Field[]): Columns {
  const heads = header.map(tidy)
  const columns: Columns = {}
  for (const f of fields) {
    const at = f.names.map((n) => heads.indexOf(n)).find((i) => i >= 0)
    if (at !== undefined) columns[f.key] = at
  }
  return columns
}

/** The row with the column names: a school's file often starts with its own name. */
export function findHeader(lines: Line[], fields: Field[]): number {
  const score = (l: Line) => Object.values(guessColumns(l.cells, fields)).length
  let best = 0
  lines.slice(0, 15).forEach((l, i) => { if (score(l) > score(lines[best]!)) best = i })
  return best
}

/** The rows below the column names, each with the line it is on. Empty ones are left out. */
export function toRows(lines: Line[], headerAt: number, columns: Columns): SheetRow[] {
  const used = Object.entries(columns).filter((e): e is [string, number] => e[1] !== undefined)
  return lines.slice(headerAt + 1).flatMap((l) => {
    const row: SheetRow = {}
    for (const [key, at] of used) if (l.cells[at]) row[key] = l.cells[at]
    return Object.keys(row).length ? [{ ...row, _line: l.line }] : []
  })
}

const MONEY = /^\D{0,5}\d[\d,]*(\.\d+)?\s*(\/-|\/=)?$/
const NOT_A_FEE = /^(problem|(sl|s|sr|serial)( no| number)?|no|total.*|.* total|.*students?|strength|section|sec|roll.*|year|session|remarks?)$/
/** The columns of a fee chart that hold amounts and are nothing else, such as "Tuition". */
export function feeColumns(lines: Line[], headerAt: number, columns: Columns): { at: number; name: string; likely: boolean }[] {
  const used = new Set(Object.values(columns))
  const below = lines.slice(headerAt + 1)
  const seen = new Set<string>()
  return (lines[headerAt]?.cells ?? []).flatMap((name, at) => {
    if (!name || used.has(at) || seen.has(tidy(name))) return []
    const filled = below.map((l) => l.cells[at] ?? '').filter(Boolean)
    if (!filled.some((v) => MONEY.test(v))) return []
    seen.add(tidy(name))
    return [{ at, name, likely: !NOT_A_FEE.test(tidy(name)) }]
  })
}

/** Their own file again, each row where it was, with what is wrong in front. */
export function withProblems(lines: Line[], headerAt: number, problems: Problem[]): { rows: Cell[][]; header: number } {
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
