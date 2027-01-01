import { ApiError } from '../api/client'

/** Display helpers. Money and dates are worked out on the server; this only writes them down. */

export function rupees(value: string | number): string {
  const n = Number(value)
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })
}

/** A calendar date (YYYY-MM-DD), read without a timezone shift. */
function calendar(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

/** A day on this device's calendar. toISOString() gives the UTC one, which is yesterday until 5:30 am in India. */
export const isoDay = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')

export const shortDay = (iso: string) => calendar(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
export const fullDay = (iso: string) => calendar(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const dayRange = (from: string, to: string) => (from === to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to)}`)

/** A calendar date some days on, or back. */
export function addDays(iso: string, days: number): string {
  const d = calendar(iso)
  d.setDate(d.getDate() + days)
  return isoDay(d)
}

/** "Today", "Tomorrow" or the day, counted from the school's own date. */
export function dueLabel(iso: string, today: string): string {
  const days = Math.round((calendar(iso).getTime() - calendar(today).getTime()) / 86_400_000)
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return days < 0 ? `Was due ${shortDay(iso)}` : `Due ${shortDay(iso)}`
}

/** 1 is Monday, as the API counts them. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export const weekdayOf = (iso: string) => ((calendar(iso).getDay() + 6) % 7) + 1

/** "09:30" as "9:30 am". */
export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'am' : 'pm'}`
}

export const isMobile = (value: string) => /^(?:\+?91|0)?[6-9]\d{9}$/.test(value.replace(/[\s-]/g, ''))

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const problemText = (caught: unknown, fallback = 'Something went wrong. Try again.') =>
  caught instanceof ApiError ? (caught.fields[0]?.message ?? caught.message) : fallback
