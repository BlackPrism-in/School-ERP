import type { StaffDay, StaffMark, StaffStatus } from '../api/types'

export const STAFF_STATUS: Record<StaffStatus, { label: string; short: string; chip: string }> = {
  present: { label: 'Present', short: 'P', chip: 'ui-chip--good' },
  late: { label: 'Late', short: 'L', chip: 'ui-chip--warn' },
  half_day: { label: 'Half day', short: 'H', chip: 'ui-chip--warn' },
  absent: { label: 'Absent', short: 'A', chip: 'ui-chip--bad' },
  leave: { label: 'On leave', short: 'Lv', chip: '' },
}
export const STAFF_STATUSES = Object.keys(STAFF_STATUS) as StaffStatus[]

/** What the page shows for someone: what was tapped, else what is saved, else approved leave. */
export type Draft = Pick<StaffMark, 'status' | 'checkIn' | 'checkOut' | 'note'>
export function shownMark(row: StaffMark, draft: Draft | undefined): Draft {
  if (draft) return draft
  if (row.status) return { status: row.status, checkIn: row.checkIn, checkOut: row.checkOut, note: row.note }
  return { status: row.onLeave ? 'leave' : null, checkIn: null, checkOut: null, note: null }
}

/** The times that go with a mark; the rest are dropped so none is left behind by a changed mind. */
export const tidy = (d: Draft): Draft => ({
  status: d.status,
  checkIn: d.status === 'late' || d.status === 'half_day' ? d.checkIn || null : null,
  checkOut: d.status === 'half_day' ? d.checkOut || null : null,
  note: (d.status && d.note?.trim()) || null,
})

export const differs = (row: StaffMark, d: Draft) =>
  row.status !== d.status || (!!d.status && (row.checkIn !== d.checkIn || row.checkOut !== d.checkOut || (row.note ?? null) !== d.note))

/** Everyone whose mark is not what the school has. */
export const toSave = (day: StaffDay, drafts: Record<string, Draft>) =>
  day.data.flatMap((row) => {
    const d = tidy(shownMark(row, drafts[row.staffId]))
    return differs(row, d) ? [{ row, entry: { staffId: row.staffId, ...d } }] : []
  })

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' })
const parts = (month: string) => month.split('-').map(Number) as [number, number]
export const monthName = (month: string) => MONTH.format(new Date(parts(month)[0], parts(month)[1] - 1, 1))
/** The month before or after: "2027-01" and -1 give "2026-12". */
export function otherMonth(month: string, by: number): string {
  const [y, m] = parts(month)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
/** Every day of the month, as YYYY-MM-DD. */
export function daysOf(month: string): string[] {
  const [y, m] = parts(month)
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}
