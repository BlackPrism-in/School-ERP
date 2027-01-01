import type { Cell, Line, NewSheet } from './xlsx'

export type MarkRow = { enrolmentId: string; rollNo: string | null; name: string; admissionNo?: string | null }
export type MarkDraft = { theory: string; practical: string; absent: boolean }
export type Paper = {
  /** Says which exam, subject and class, so a sheet can't be used for another. */
  title: string
  maxima: { theory: number; practical: number }
  students: MarkRow[]
}

const TITLE = 'Marks: '
export const sheetTitle = (exam: string, subject: string, section: string) => `${TITLE}${exam}, ${subject}, ${section}`.replace(/\s+/g, ' ').trim()

/** The class, ready to fill in, with any marks already entered. */
export function marksRows(paper: Paper, draft: Record<string, MarkDraft>): Pick<NewSheet, 'rows' | 'header' | 'widths' | 'numbers'> & { header: number } {
  const adm = paper.students.some((s) => s.admissionNo)
  const practical = paper.maxima.practical > 0
  const mark = (v: string | number): Cell => (v === '' ? null : Number(v))
  return {
    header: 3,
    numbers: true,
    widths: [...(adm ? [18] : []), 8, 30, 22, ...(practical ? [22] : [])],
    rows: [
      [paper.title],
      ['Type the marks. Write AB for a student who was absent. Leave a cell empty if it is not marked yet.'],
      [...(adm ? ['Admission number'] : []), 'Roll', 'Student', `Theory (out of ${paper.maxima.theory})`, ...(practical ? [`Practical (out of ${paper.maxima.practical})`] : [])],
      ...paper.students.map((s) => {
        const d = draft[s.enrolmentId]
        return [
          ...(adm ? [s.admissionNo ?? null] : []), s.rollNo, s.name,
          d?.absent ? 'AB' : mark(d?.theory ?? ''),
          ...(practical ? [d?.absent ? 'AB' : mark(d?.practical ?? '')] : []),
        ]
      }),
    ],
  }
}

const digits = (s: string) => s.replace(/[০-৯०-९]/g, (c) => String((c.charCodeAt(0) - 0x0966) % 0x80))
const plain = (s: string) => digits(s).toLowerCase().replace(/['’`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
const roll = (s: string) => plain(s).replace(/^0+(?=\d)/, '')

/** "Asha" and "Roy Asha" are both Asha Roy; "Asha Sen" is not. */
function sameName(a: string, b: string) {
  const [x, y] = [plain(a).split(' '), plain(b).split(' ')]
  return x.every((w) => y.includes(w)) || y.every((w) => x.includes(w))
}

const ABSENT = new Set(['ab', 'a', 'abs', 'absent'])
type Read = number | 'absent' | null | { problem: string }
function readMark(text: string, max: number, part: string): Read {
  const t = digits(text).trim()
  if (/^[-–—.]*$/.test(t)) return null
  if (ABSENT.has(plain(t))) return 'absent'
  if (!/^\d+(\.\d+)?$/.test(t)) return { problem: `“${text}” is not a mark.` }
  if (Number(t) > max) return { problem: `${t} is more than ${part} is out of, ${max}.` }
  if (!/^\d+(\.\d{1,2}0*)?$/.test(t)) return { problem: `${t} has too many decimals.` }
  return Number(t)
}

const YES = new Set(['yes', 'y', 'true', '1', 'x', '✓', '✔', ...ABSENT])
const NO = new Set(['', 'no', 'n', 'false', '0', 'p', 'present'])

function columnsOf(cells: string[], paper: Paper) {
  const h = cells.map(plain)
  const at = (...tests: RegExp[]) => tests.map((t) => h.findIndex((c) => t.test(c))).find((i) => i >= 0) ?? -1
  // With one part only, "Marks" can mean nothing else.
  const only = paper.maxima.practical === 0
  return {
    adm: at(/^(admission|adm|admn)( (no|number))?$/),
    roll: at(/^(class )?roll( (no|number))?$/),
    name: at(/^(student|students name|student name|name|name of( the)? student|full name)$/),
    theory: at(/^(theory|written)\b/, ...(only ? [/^(marks|score|obtained)\b/, /^total\b/] : [])),
    practical: at(/^(practical|oral|project)\b/),
    absent: at(/^(absent|ab)$/),
  }
}
const findColumns = (lines: Line[], paper: Paper) =>
  lines.slice(0, 15).findIndex((l) => {
    const c = columnsOf(l.cells, paper)
    return (c.adm >= 0 || c.roll >= 0 || c.name >= 0) && (c.theory >= 0 || c.practical >= 0)
  })
export const hasMarks = (lines: Line[], paper: Paper) => findColumns(lines, paper) >= 0

export type Filled = { marks: Record<string, MarkDraft>; problems: { line: number; message: string }[] }

/** What a sheet says about this class. Throws a message when it is not for this paper at all. */
export function readMarks(lines: Line[], paper: Paper, draft: Record<string, MarkDraft>): Filled {
  const title = lines.slice(0, 5).map((l) => l.cells[0] ?? '').find((c) => c.startsWith(TITLE))
  if (title && title !== paper.title) {
    throw new Error(`This sheet is for ${title.slice(TITLE.length)}. You have ${paper.title.slice(TITLE.length)} open.`)
  }

  const headerAt = findColumns(lines, paper)
  if (headerAt < 0) {
    throw new Error(`No marks found. The sheet needs a column called Roll or Student, and one called Theory${paper.maxima.practical ? ' or Practical' : ' or Marks'}.`)
  }
  const col = columnsOf(lines[headerAt]!.cells, paper)

  const out: Filled = { marks: {}, problems: [] }
  const seen = new Map<string, number>()
  for (const { line, cells } of lines.slice(headerAt + 1)) {
    const cell = (i: number) => cells[i] ?? ''
    const [adm, rollNo, name] = [cell(col.adm), cell(col.roll), cell(col.name)]
    const theory = readMark(cell(col.theory), paper.maxima.theory, 'theory')
    const practical = readMark(cell(col.practical), paper.maxima.practical, 'practical')
    const ticked = plain(cell(col.absent)) || cell(col.absent)
    if ((theory === null && practical === null && NO.has(ticked)) || !(adm || rollNo || name)) continue
    const say = (message: string) => out.problems.push({ line, message })

    // The surest first: names repeat, and rolls are sometimes missing.
    const byAdm = adm ? paper.students.filter((s) => s.admissionNo && plain(s.admissionNo) === plain(adm)) : []
    const byRoll = rollNo ? paper.students.filter((s) => s.rollNo && roll(s.rollNo) === roll(rollNo)) : []
    const byName = name ? paper.students.filter((s) => plain(s.name) === plain(name)) : []
    const found = adm && paper.students.some((s) => s.admissionNo) ? byAdm : rollNo ? byRoll : byName
    const who = name || (adm ? `Admission number ${adm}` : `Roll ${rollNo}`)
    if (found.length > 1) { say(`More than one student is called ${name}. Add their roll numbers.`); continue }
    const student = found[0]
    if (!student) { say(`${who} is not in this class.`); continue }
    // Sorting one column alone in Excel puts every mark beside the wrong child.
    if (name && !sameName(name, student.name)) { say(`${adm ? `Admission number ${adm}` : `Roll ${rollNo}`} is ${student.name} here, not ${name}.`); continue }
    if (seen.has(student.enrolmentId)) { say(`${student.name} is already on row ${seen.get(student.enrolmentId)}.`); continue }
    seen.set(student.enrolmentId, line)

    const bad = [theory, practical].find((m): m is { problem: string } => typeof m === 'object' && m !== null)
    if (bad) { say(`${student.name}: ${bad.problem}`); continue }
    if (!YES.has(ticked) && !NO.has(ticked)) { say(`${student.name}: “${cell(col.absent)}” is not a yes or no for absent.`); continue }
    const marks = [theory, practical].filter((m): m is number => typeof m === 'number')
    const absent = theory === 'absent' || practical === 'absent' || YES.has(ticked)
    if (absent && marks.length) { say(`${student.name} is absent and has marks too. Keep one.`); continue }

    const now = draft[student.enrolmentId]
    const keep = (m: Read, was: string | undefined) => (typeof m === 'number' ? String(m) : String(was ?? ''))
    out.marks[student.enrolmentId] = absent
      ? { theory: '', practical: '', absent: true }
      : { theory: keep(theory, now?.theory), practical: keep(practical, now?.practical), absent: false }
  }
  return out
}
