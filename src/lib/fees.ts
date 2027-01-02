import type { BillEffect } from '../api/types'
import { under100 } from './certificates'
import { plural, rupees } from './format'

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

export const offText = (c: { type: 'percent' | 'fixed'; value: string }) =>
  c.type === 'percent' ? `${Number(c.value)}% off` : `${rupees(c.value)} off for the year`

/** What a change does to bills already sent, said before it is saved. */
export function effectText(e: BillEffect): string {
  const kept = e.paidBills ? ` ${plural(e.paidBills, 'bill')} with money paid on ${e.paidBills === 1 ? 'it stays as it is' : 'them stay as they are'}.` : ''
  if (!e.bills) return `No bill changes.${kept}`
  return `${plural(e.bills, 'unpaid bill')} will change${e.before === e.after ? '. The total stays the same' : `: ${rupees(e.before)} in all becomes ${rupees(e.after)}`}.${kept}`
}

const METHOD: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', cheque: 'Cheque', bank_transfer: 'Bank transfer', online: 'Online' }
export const paidBy = (method: string) => METHOD[method] ?? method

/** "One lakh twenty thousand rupees and fifty paise only", so a figure on paper can't be altered unseen. */
export function amountInWords(amount: string | number): string {
  const all = paise(amount)
  const whole = (n: number): string =>
    [
      n >= 1e7 && `${whole(Math.floor(n / 1e7))} crore`,
      n % 1e7 >= 1e5 && `${under100(Math.floor((n % 1e7) / 1e5))} lakh`,
      n % 1e5 >= 1000 && `${under100(Math.floor((n % 1e5) / 1000))} thousand`,
      n % 1000 >= 100 && `${under100(Math.floor((n % 1000) / 100))} hundred`,
      under100(n % 100),
    ].filter(Boolean).join(' ')
  const r = Math.floor(all / 100)
  const p = all % 100
  const words = `${[r && `${whole(r)} ${r === 1 ? 'rupee' : 'rupees'}`, p && `${under100(p)} paise`].filter(Boolean).join(' and ') || 'zero rupees'} only`
  return words[0]!.toUpperCase() + words.slice(1)
}
