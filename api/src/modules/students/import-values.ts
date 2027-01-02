/** Reads what people really type into a school's spreadsheet. */

/** ৯৮৭ and ९८७ as 987. */
export const latinDigits = (s: string) =>
  s.replace(/[০-৯०-९]/g, (c) => String((c.charCodeAt(0) - 0x0966) % 0x80))

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** A date as YYYY-MM-DD, or why not. Day first, as written in India. `century` completes a two-digit year. */
export function readDay(text: string, example: string, century: (yy: number) => number): { date: string } | { problem: string } {
  const unreadable = { problem: `Can’t read “${text}” as a date. Write it as day/month/year, like ${example}.` }
  const t = latinDigits(text.trim())
  let y: number, m: number, d: number

  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const dmy = t.match(/^(\d{1,2})[\s./-]+(\d{1,2}|[a-z]{3,9})[\s.,/-]+(\d{4}|\d{2})$/i)
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else if (dmy) {
    d = Number(dmy[1])
    m = /^\d/.test(dmy[2]!) ? Number(dmy[2]) : MONTHS.indexOf(dmy[2]!.slice(0, 3).toLowerCase()) + 1
    y = Number(dmy[3])
    if (dmy[3]!.length === 2) y += century(y)
  } else return unreadable

  const made = new Date(Date.UTC(y, m - 1, d))
  if (made.getUTCFullYear() !== y || made.getUTCMonth() !== m - 1 || made.getUTCDate() !== d) {
    return m > 12 && m <= 31 && d <= 12 ? unreadable : { problem: `There is no such date as ${text.trim()}.` }
  }
  return { date: made.toISOString().slice(0, 10) }
}

export function readBirthDate(text: string, today: string): { date: string } | { problem: string } {
  // "14" is 2014: nobody at school was born in 1914.
  const day = readDay(text, '15/07/2014', (yy) => (yy <= Number(today.slice(2, 4)) ? 2000 : 1900))
  if ('problem' in day) return day
  if (day.date > today) return { problem: `${text.trim()} is in the future.` }
  if (day.date < '1900') return { problem: `${text.trim()} is too long ago.` }
  return day
}

/**
 * Money as schools write it: "₹1,250.50", "Rs. 1250/-", "1,250 Dr". An amount
 * the school owes the family ("500 Cr", "-500", "(500)") comes back as an advance.
 */
export function readAmount(text: string): { amount: string; advance?: boolean } | { problem: string } {
  const unreadable = { problem: `Can’t read “${text.trim()}” as an amount. Write it as a number, like 1250.` }
  const t = latinDigits(text).toLowerCase().replace(/\s+/g, '')
  if (/^(-|–|—|nil|none|na|n\/a)?$/.test(t)) return { amount: '0' }
  const m = /^(\(|-)?(?:₹|rs\.?|inr)?(-)?([\d,]+(?:\.\d+)?)(?:\/-|\/=)?(\))?(cr|dr)?\.?$/.exec(t)
  if (!m || (m[1] === '(') !== Boolean(m[4])) return unreadable
  const digits = m[3]!.replace(/,/g, '')
  const [whole = '', part = ''] = digits.split('.')
  if (!whole) return unreadable
  if (part.length > 2 && /[1-9]/.test(part.slice(2))) return { problem: `${text.trim()} has more than two decimal places.` }
  if (whole.replace(/^0+/, '').length > 7) return { problem: `${text.trim()} is too large for one bill.` }
  const amount = `${Number(whole)}${part ? `.${part.slice(0, 2)}` : ''}`
  return m[1] || m[2] || m[5] === 'cr' ? { amount, advance: true } : { amount }
}

const GENDERS: Record<string, string> = {
  m: 'male', male: 'male', boy: 'male',
  f: 'female', female: 'female', girl: 'female',
  o: 'other', other: 'other', transgender: 'other', t: 'other',
  u: 'undisclosed', undisclosed: 'undisclosed', 'not specified': 'undisclosed',
}
export const readGender = (text: string) => GENDERS[text.trim().toLowerCase().replace(/\.$/, '')]

const RELATIONS: Record<string, string> = {
  father: 'father', f: 'father', dad: 'father', 'f/o': 'father', papa: 'father', baba: 'father',
  mother: 'mother', m: 'mother', mom: 'mother', mum: 'mother', 'm/o': 'mother', maa: 'mother', ma: 'mother',
  guardian: 'guardian', g: 'guardian', parent: 'guardian',
}
/** An uncle or a grandmother is a real contact, kept as "other". */
export const readRelation = (text: string | undefined) => (text ? RELATIONS[text.trim().toLowerCase()] ?? 'other' : 'guardian')

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii']

/** "Class VI", "Std. 6", "6th" and "6" are all the same class. */
export function classKey(name: string): string {
  const lower = latinDigits(name.trim().toLowerCase())
  const bare = lower.replace(/^(class|grade|standard|std|cl)(?![a-z])[\s.\-–:]*/, '') || lower
  const [first = '', ...rest] = bare.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
  const roman = ROMAN.indexOf(first)
  return [roman >= 0 ? String(roman + 1) : first.replace(/^0*(\d+)(st|nd|rd|th)?$/, '$1'), ...rest].join(' ')
}
/** 1 to 12, or nothing for nursery and the like. */
export function classNumber(name: string): number | null {
  const n = Number(/^\d+/.exec(classKey(name))?.[0])
  return n >= 1 && n <= 12 ? n : null
}
const sectionKey = (name: string) => name.trim().toLowerCase().replace(/^(section|sec)(?![a-z])[\s.\-–:]*/, '')

export type Section = { id: string; class_level_id: string; branch_id: string; class_name: string; section_name: string }

/** The one section meant, or what to say when it could be none or several. */
export function findSection(sections: Section[], className: string, sectionName?: string): { section: Section } | { field: string; problem: string } {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const exact = sections.filter((s) => same(s.class_name, className))
  const inClass = exact.length ? exact : sections.filter((s) => classKey(s.class_name) === classKey(className))

  // "6A" or "VI-A" in one column.
  const joined = (s: Section) => `${classKey(s.class_name)}${sectionKey(s.section_name)}`.replace(/ /g, '')
  const found = sectionName
    ? inClass.filter((s) => sectionKey(s.section_name) === sectionKey(sectionName))
    : inClass.length
      ? inClass
      : sections.filter((s) => joined(s) === classKey(className).replace(/ /g, ''))

  if (found.length === 1) return { section: found[0]! }
  if (!inClass.length && !found.length) return { field: 'className', problem: `There is no class called “${className}” this year.` }
  if (!found.length) return { field: 'sectionName', problem: `${inClass[0]!.class_name} has no section “${sectionName}”.` }
  const names = [...new Set(found.map((s) => s.section_name))]
  return names.length > 1
    ? { field: 'sectionName', problem: `${found[0]!.class_name} has sections ${names.slice(0, -1).join(', ')} and ${names.at(-1)}. Say which one.` }
    : { field: 'className', problem: `${found[0]!.class_name} ${names[0]} is in more than one branch. Add this student by hand.` }
}
