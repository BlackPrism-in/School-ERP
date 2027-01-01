/** Helpers for the fee pages. Money that counts is worked out on the server. */

/** Whole paise, so that adding what someone is typing never drifts. */
export const paise = (amount: string | number) => Math.round(Number(amount || 0) * 100)

/** The same day some months on, or the last day of a shorter month. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(y!, m! - 1 + months + 1, 0)
  const day = Math.min(d!, last.getDate())
  return [last.getFullYear(), last.getMonth() + 1, day].map((n) => String(n).padStart(2, '0')).join('-')
}

/** Payments in a year, spread evenly: 4 of them are 3 months apart. */
export const monthsApart = (payments: number) => Math.max(1, Math.floor(12 / payments))

export const isAmount = (v: string) => /^\d{1,7}(\.\d{1,2})?$/.test(v)

/** "98765 43210", which Excel also leaves alone. */
export const localPhone = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, '$1 $2')

export const REMINDER = { sent: 'Arrived', waiting: 'On its way', failed: 'Did not arrive', no_phone: 'No app on their phone' } as const
