import type { Cell, NewSheet } from './xlsx'
import type { Trends } from '../api/types'

/** What the trend charts and their Excel copies are made of. Every sum comes from the server. */

/** Short enough for the side of a chart: ₹500, ₹20K, ₹1.5L, ₹2Cr. */
export function shortRupees(n: number): string {
  const unit = ([[1e7, 'Cr'], [1e5, 'L'], [1e3, 'K']] as const).find(([size]) => n >= size)
  return unit ? `₹${Number((n / unit[0]).toFixed(1))}${unit[1]}` : `₹${Number(n.toFixed(0))}`
}

/** Round steps from nothing to just above the highest amount. */
export function moneyTicks(highest: number): number[] {
  if (highest <= 0) return [0]
  const rough = highest / 4
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((n) => n * size).find((n) => n >= rough)!)
  const ticks = [0]
  while (ticks.at(-1)! < highest) ticks.push(ticks.length * step)
  return ticks
}

/** Attendance sits near the top, so the scale starts near the lowest month and says so. */
export function percentTicks(values: (number | null)[]): number[] {
  const lowest = Math.min(100, ...values.filter((v): v is number => v !== null))
  const step = lowest >= 60 ? 10 : 20
  const from = Math.max(0, Math.min(100 - 2 * step, Math.floor(lowest / step) * step))
  return Array.from({ length: (100 - from) / step + 1 }, (_, i) => from + i * step)
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-04" as "April 2026". */
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`
export const shortMonth = (month: string) => monthName(month).slice(0, 3)

export const LATE: Record<string, string> = { not_due: 'Not due yet', to_30: 'Up to 30 days late', to_90: '31 to 90 days late', over_90: 'More than 90 days late' }

const sheet = (name: string, title: string, head: string[], rows: Cell[][]): NewSheet => ({
  name, header: 3, numbers: true, widths: head.map((h, i) => (i ? Math.max(14, h.length + 3) : 24)), rows: [[title], [], head, ...rows],
})
export const feeSheet = (year: string, f: NonNullable<Trends['fees']>): NewSheet =>
  sheet('Fees', `Fees month by month, ${year}`, ['Month', 'Collected (₹)', 'Payments', 'Fell due (₹)', 'Paid of that (₹)', 'Not paid yet (₹)'],
    f.months.map((m) => [monthName(m.month), Number(m.collected), m.payments, Number(m.due), Number(m.paid), Number(m.unpaid)]))
export function attendanceSheet(year: string, a: NonNullable<Trends['attendance']>): NewSheet {
  const s = sheet('Attendance', `Attendance, ${year}`, ['Class', 'This year (%)', 'Last 30 days (%)', `Students under ${a.low.below}%`, 'Students'],
    a.classes.map((c) => [c.name, c.percentage, c.recent, c.low, c.students]))
  return { ...s, rows: [...s.rows, [], ['Month', 'Attendance (%)', 'School days marked'], ...a.months.filter((m) => m.days).map((m): Cell[] => [monthName(m.month), m.percentage, m.days])] }
}
