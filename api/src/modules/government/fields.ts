import { classNumber, latinDigits, readBirthDate, readGender } from '../students/import-values.js'

/**
 * What UDISE+ asks about each student, with the numbers and codes printed on
 * its form ("Data Capture Format"). One list writes the sheet and reads it
 * back, so the two cannot drift apart.
 *
 * When a new year's form comes out: compare it with this list, then change FORM.
 */
export const FORM = 'UDISE+ 2025-26'

/** A student as the database keeps it, with what the rest of the school's records say. */
export type Kept = {
  gender: string | null
  date_of_birth: string | null
  mother_name: string | null
  father_name: string | null
  guardian_name: string | null
  address_line: string | null
  city: string | null
  postal_code: string | null
  mother_tongue: number | null
  category: string | null
  minority: number | null
  below_poverty_line: boolean | null
  antyodaya: boolean | null
  disadvantaged: boolean | null
  special_needs: boolean | null
  impairment: number | null
  disability_certificate: boolean | null
  disability_percent: number | null
  nationality: string | null
  out_of_school: number | null
  blood_group: string | null
  admission_date: string | null
  medium: number | null
  stream: number | null
  before_status: number | null
  before_class: string | null
  before_result: number | null
  before_percent: number | null
  before_days: number | null
  rte_admission: boolean | null
  pen: string | null
  apaar_id: string | null
  apaar_consent: boolean | null
}
export type Column = keyof Kept

export type Person = Kept & {
  id: string
  name: string
  admissionNo: string
  rollNo: string | null
  sectionId: string
  className: string
  sectionName: string
  linkedMother: string | null
  linkedFather: string | null
  linkedGuardian: string | null
  mobile: string | null
  otherMobile: string | null
  email: string | null
  /** Last year's enrolment here, which answers the "before" questions itself. */
  lastYear: { className: string; result: number | null; percent: number | null; days: number | null } | null
}

type Choice = [code: number, label: string]
type Read = { value: string | number | boolean | null } | { problem: string }

export type Field = {
  key: string
  label: string
  /** The question's number on the form. */
  ref?: string
  group: 'student' | 'family' | 'school'
  /** Absent: it comes from elsewhere in the school's records. */
  column?: Column
  choices?: Choice[]
  date?: true
  help?: string
  show: (p: Person) => string
  read?: (text: string, today: string) => Read
  needed?: (p: Person) => boolean
}

const YES_NO: Choice[] = [[1, 'Yes'], [2, 'No']]
const GENDER: Choice[] = [[1, 'Male'], [2, 'Female'], [3, 'Transgender']]
const CATEGORY: Choice[] = [[1, 'General'], [2, 'SC'], [3, 'ST'], [4, 'OBC']]
const MINORITY: Choice[] = [[1, 'Muslim'], [2, 'Christian'], [3, 'Sikh'], [4, 'Buddhist'], [5, 'Parsi'], [6, 'Jain'], [7, 'Not applicable']]
const OUT_OF_SCHOOL: Choice[] = [[0, 'No'], [1, 'Yes, back at school this year'], [2, 'Yes, back at school in an earlier year']]
const STREAM: Choice[] = [[1, 'Arts'], [2, 'Science'], [3, 'Commerce'], [4, 'Vocational'], [5, 'Other']]
const BEFORE: Choice[] = [[1, 'This school'], [2, 'Another school'], [3, 'Anganwadi or ECCE centre'], [4, 'Not studying']]
const RESULT: Choice[] = [[1, 'Passed or promoted'], [3, 'Not promoted'], [4, 'Promoted without an exam'], [6, 'Repeated by choice']]
const IMPAIRMENT: Choice[] = [
  [1, 'Blindness'], [2, 'Low vision'], [3, 'Hearing impairment'], [4, 'Speech and language'], [5, 'Locomotor disability'], [6, 'Mental illness'],
  [7, 'Specific learning disability'], [8, 'Cerebral palsy'], [9, 'Autism spectrum disorder'], [10, 'Multiple disabilities'], [11, 'Leprosy cured'], [12, 'Dwarfism'],
  [13, 'Intellectual disability'], [14, 'Muscular dystrophy'], [15, 'Chronic neurological condition'], [16, 'Multiple sclerosis'], [17, 'Thalassemia'],
  [18, 'Haemophilia'], [19, 'Sickle cell disease'], [20, 'Acid attack victim'], [21, 'Parkinson’s disease'],
]
// The likeliest around Siliguri first.
const LANGUAGE: Choice[] = [
  [2, 'Bengali'], [4, 'Hindi'], [11, 'Nepali'], [19, 'English'], [18, 'Urdu'], [39, 'Santhali'], [64, 'Kuruk'], [62, 'Mundari'], [51, 'Maithili'], [27, 'Lepcha'], [26, 'Bhutia'],
  [28, 'Limboo'], [1, 'Assamese'], [20, 'Bodo'], [13, 'Punjabi'], [12, 'Odia'], [3, 'Gujarati'], [10, 'Marathi'], [16, 'Tamil'], [17, 'Telugu'], [8, 'Malayalam'], [5, 'Kannada'],
  [6, 'Kashmiri'], [7, 'Konkani'], [9, 'Manipuri'], [14, 'Sanskrit'], [15, 'Sindhi'], [22, 'Dogri'], [23, 'Khasi'], [24, 'Garo'], [25, 'Mizo'], [30, 'Hmar'],
  [31, 'Bishnupriya Manipuri'], [32, 'Karbi'], [56, 'Rajasthani'], [60, 'Tibetan'], [63, 'Khadia'], [65, 'Ho'], [29, 'French'],
  [97, 'Other foreign language'], [99, 'Other Indian language'],
]
// The form's list of mediums is a shorter one.
const MEDIUM: Choice[] = [
  ...[19, 2, 4, 11, 18, 39, 51, 27, 26, 28, 1, 20, 13, 12, 3, 10, 16, 17, 8, 5, 6, 7, 9, 14, 15, 22, 23, 24, 25, 30, 31, 32, 29]
    .map((code) => LANGUAGE.find(([c]) => c === code)!),
  [97, 'Foreign medium'],
]

const plain = (s: string) => latinDigits(s).toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

/** "4-OBC": the code the form wants, and the word a person checks it by. */
export const coded = (list: Choice[], code: number | null) => {
  const found = list.find(([c]) => c === code)
  return found ? `${found[0]}-${found[1]}` : ''
}

/** Takes "4", "OBC" or "4-OBC". */
function pick(list: Choice[], text: string): number | undefined {
  const t = plain(text)
  const exact = list.find(([code, label]) => t === plain(label) || t === `${code} ${plain(label)}` || /^0*\d+$/.test(t) && Number(t) === code)
  return exact?.[0]
}
const wanted = (list: Choice[]) => (list.length > 8 ? `${list.slice(0, 3).map(([, l]) => l).join(', ')} and so on, as on the form` : list.map(([, l]) => l).join(', '))
const unknown = (text: string, list: Choice[]) => ({ problem: `“${text}” is not an answer here. Use ${wanted(list)}.` })

type Extra = Partial<Omit<Field, 'key' | 'label' | 'column' | 'show' | 'read' | 'group'>>
type Group = Field['group']

const choice = (group: Group, key: string, column: Column, label: string, list: Choice[], extra: Extra = {}): Field => ({
  key, label, group, column, choices: list, ...extra,
  show: (p) => coded(list, p[column] as number | null),
  read: (t) => {
    const code = pick(list, t)
    return code === undefined ? unknown(t, list) : { value: code }
  },
})
const yesNo = (group: Group, key: string, column: Column, label: string, extra: Extra = {}): Field => ({
  key, label, group, column, choices: YES_NO, ...extra,
  show: (p) => (p[column] === null ? '' : p[column] ? '1-Yes' : '2-No'),
  read: (t) => {
    const code = { y: 1, true: 1, n: 2, false: 2 }[plain(t)] ?? pick(YES_NO, t)
    return code === undefined ? unknown(t, YES_NO) : { value: code === 1 }
  },
})
const words = (group: Group, key: string, column: Column, label: string, max: number, extra: Extra = {}): Field => ({
  key, label, group, column, ...extra,
  show: (p) => (p[column] as string | null) ?? '',
  read: (t) => (t.length > max ? { problem: `This is longer than ${max} letters.` } : { value: t }),
})
const digits = (group: Group, key: string, column: Column, label: string, shape: RegExp, problem: string, extra: Extra = {}): Field => ({
  key, label, group, column, ...extra,
  show: (p) => (p[column] as string | null) ?? '',
  read: (t) => {
    const n = latinDigits(t).replace(/[\s-]/g, '')
    return shape.test(n) ? { value: n } : { problem }
  },
})
const number = (group: Group, key: string, column: Column, label: string, max: number, whole: boolean, extra: Extra = {}): Field => ({
  key, label, group, column, ...extra,
  show: (p) => (p[column] === null ? '' : String(p[column])),
  read: (t) => {
    const n = Number(latinDigits(t).replace(/%$/, '').trim() || NaN)
    return n >= 0 && n <= max && (!whole || Number.isInteger(n)) ? { value: whole ? n : Math.round(n * 100) / 100 } : { problem: `Write a${whole ? ' whole' : ''} number from 0 to ${max}.` }
  },
})
const date = (group: Group, key: string, column: Column, label: string, extra: Extra = {}): Field => ({
  key, label, group, column, date: true, ...extra,
  show: (p) => dayFirst(p[column] as string | null),
  read: (t, today) => {
    const d = readBirthDate(t, today)
    return 'date' in d ? { value: d.date } : d
  },
})
const fixed = (group: Group, key: string, label: string, show: Field['show'], extra: Extra = {}): Field => ({ key, label, group, show, ...extra })

export const dayFirst = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '')
const always = () => true
const phone = (v: string | null) => (v ?? '').replace(/^\+91/, '')

/** A name kept for the form, or the linked parent's. */
const parent = (key: string, column: 'mother_name' | 'father_name' | 'guardian_name', linked: 'linkedMother' | 'linkedFather' | 'linkedGuardian', label: string, extra: Extra): Field => ({
  ...words('family', key, column, label, 160, extra),
  show: (p) => p[column] ?? p[linked] ?? '',
})
/** About the year before, unless the student was already here then. */
const before = (field: Field, here: Field['show']): Field => ({ ...field, show: (p) => (p.lastYear ? here(p) : field.show(p)) })

const categoryCode = (text: string | null) => {
  const t = plain(text ?? '')
  if (/^(gen|general|ur|unreserved|none)$/.test(t)) return 1
  if (/^(sc|scheduled caste)$/.test(t)) return 2
  if (/^(st|scheduled tribe)$/.test(t)) return 3
  return /^(obc|other backward class)/.test(t) ? 4 : pick(CATEGORY, t) ?? null
}
const GENDER_CODE: Record<string, number> = { male: 1, female: 2, other: 3 }

export const FIELDS: Field[] = [
  fixed('student', 'admissionNo', 'Admission number', (p) => p.admissionNo, { ref: '4.2.1' }),
  fixed('student', 'name', 'Name', (p) => p.name.toUpperCase(), { ref: '4.1.1' }),
  fixed('student', 'className', 'Class', (p) => p.className),
  fixed('student', 'sectionName', 'Section', (p) => p.sectionName),
  fixed('student', 'rollNo', 'Roll number', (p) => p.rollNo ?? ''),
  digits('student', 'pen', 'pen', 'PEN', /^\d{11}$/, 'A PEN has 11 digits.', { help: 'The Permanent Education Number, 11 digits. UDISE+ gives it to the student.' }),
  {
    ...choice('student', 'gender', 'gender', 'Gender', GENDER, { ref: '4.1.2', needed: always }),
    show: (p) => coded(GENDER, GENDER_CODE[p.gender ?? ''] ?? null),
    read: (t) => {
      const code = pick(GENDER, t) ?? GENDER_CODE[readGender(t) ?? '']
      return code ? { value: ['male', 'female', 'other'][code - 1]! } : unknown(t, GENDER)
    },
  },
  date('student', 'dateOfBirth', 'date_of_birth', 'Date of birth', { ref: '4.1.3', needed: always }),
  parent('motherName', 'mother_name', 'linkedMother', 'Mother’s name', { ref: '4.1.4', needed: always, help: 'In full, as in the admission register.' }),
  parent('fatherName', 'father_name', 'linkedFather', 'Father’s name', { ref: '4.1.5', needed: (p) => !(p.guardian_name ?? p.linkedGuardian), help: 'In full, as in the admission register.' }),
  parent('guardianName', 'guardian_name', 'linkedGuardian', 'Guardian’s name', { ref: '4.1.6', help: 'Only if the child lives with a guardian.' }),
  words('family', 'address', 'address_line', 'Address', 300, { ref: '4.1.9 a', needed: (p) => !p.city }),
  words('family', 'city', 'city', 'Town or village', 80, { ref: '4.1.9 a' }),
  digits('family', 'pincode', 'postal_code', 'PIN code', /^[1-9]\d{5}$/, 'A PIN code has 6 digits.', { ref: '4.1.9 b', needed: always }),
  fixed('family', 'mobile', 'Mobile', (p) => phone(p.mobile), { ref: '4.1.10 a', needed: always }),
  fixed('family', 'otherMobile', 'Other mobile', (p) => phone(p.otherMobile), { ref: '4.1.10 b' }),
  fixed('family', 'email', 'Email', (p) => p.email ?? '', { ref: '4.1.11' }),
  choice('student', 'motherTongue', 'mother_tongue', 'Mother tongue', LANGUAGE, { ref: '4.1.12', needed: always }),
  {
    ...choice('student', 'category', 'category', 'Social category', CATEGORY, { ref: '4.1.13', needed: always }),
    show: (p) => coded(CATEGORY, categoryCode(p.category)),
    read: (t) => {
      const code = categoryCode(t)
      // OBC-A and OBC-B matter to the state, so the school's own word stays.
      return code ? { value: code === 4 && /^obc[\s-]*[ab]$/i.test(t) ? `OBC-${t.at(-1)!.toUpperCase()}` : CATEGORY[code - 1]![1] } : unknown(t, CATEGORY)
    },
  },
  choice('student', 'minority', 'minority', 'Minority group', MINORITY, { ref: '4.1.14', needed: always }),
  yesNo('family', 'belowPovertyLine', 'below_poverty_line', 'Below the poverty line (BPL)', { ref: '4.1.15', needed: always }),
  yesNo('family', 'antyodaya', 'antyodaya', 'Antyodaya Anna Yojana (AAY)', { ref: '4.1.15 a', needed: (p) => p.below_poverty_line === true }),
  yesNo('family', 'disadvantaged', 'disadvantaged', 'EWS or disadvantaged group', { ref: '4.1.16', needed: always }),
  yesNo('student', 'specialNeeds', 'special_needs', 'Child with special needs (CWSN)', { ref: '4.1.17', needed: always }),
  choice('student', 'impairment', 'impairment', 'Type of impairment', IMPAIRMENT, { ref: '4.1.17 a', needed: (p) => p.special_needs === true }),
  yesNo('student', 'disabilityCertificate', 'disability_certificate', 'Has a disability certificate', { ref: '4.1.17 b', needed: (p) => p.special_needs === true }),
  number('student', 'disabilityPercent', 'disability_percent', 'Disability %', 100, true, { ref: '4.1.17 b', needed: (p) => p.special_needs === true && p.disability_certificate === true }),
  {
    ...words('student', 'nationality', 'nationality', 'Nationality', 60, { ref: '4.1.18', needed: always, help: 'Indian, or the other country’s, such as Nepali.' }),
    read: (t) => {
      if (/^(yes|y|1|1 yes|india|indian)$/.test(plain(t))) return { value: 'Indian' }
      return /^(no|n|2|2 no)$/.test(plain(t)) ? { problem: 'Write the nationality, such as Nepali.' } : { value: t.slice(0, 60) }
    },
  },
  choice('student', 'outOfSchool', 'out_of_school', 'Was an out-of-school child', OUT_OF_SCHOOL, { ref: '4.1.19', needed: always }),
  {
    ...words('student', 'bloodGroup', 'blood_group', 'Blood group', 8, { ref: '4.1.20' }),
    read: (t) => {
      const v = t.toUpperCase().replace(/\s*(\+\s*VE|POSITIVE|POS)$/, '+').replace(/\s*(-\s*VE|NEGATIVE|NEG)$/, '-').replace(/\s/g, '')
      return v.length > 8 ? { problem: 'Write it like B+ or O-.' } : { value: v }
    },
  },
  date('school', 'admissionDate', 'admission_date', 'Admission date', { ref: '4.2.2', needed: always }),
  choice('school', 'medium', 'medium', 'Medium of teaching', MEDIUM, { ref: '4.2.3 a', needed: always }),
  choice('school', 'stream', 'stream', 'Stream', STREAM, { ref: '4.2.4', needed: (p) => (classNumber(p.className) ?? 0) > 10, help: 'Classes 11 and 12 only.' }),
  before(choice('school', 'beforeStatus', 'before_status', 'Studied last year at', BEFORE, { ref: '4.2.5 a', needed: always }), () => '1-This school'),
  before(words('school', 'beforeClass', 'before_class', 'Class last year', 40, { ref: '4.2.5 b', needed: (p) => p.before_status === 1 || p.before_status === 2 }), (p) => p.lastYear!.className),
  yesNo('school', 'rteAdmission', 'rte_admission', 'Admitted under RTE section 12C', { ref: '4.2.6 a', needed: (p) => (classNumber(p.className) ?? 0) <= 8 }),
  before(choice('school', 'beforeResult', 'before_result', 'Result last year', RESULT, { ref: '4.2.7 a' }), (p) => coded(RESULT, p.lastYear!.result)),
  before(number('school', 'beforePercent', 'before_percent', 'Marks last year %', 100, false, { ref: '4.2.7 b' }), (p) => String(p.lastYear!.percent ?? '')),
  before(number('school', 'beforeDays', 'before_days', 'Days attended last year', 366, true, { ref: '4.2.8' }), (p) => String(p.lastYear!.days ?? '')),
  digits('student', 'apaarId', 'apaar_id', 'APAAR ID', /^\d{12}$/, 'An APAAR ID has 12 digits.', { help: '12 digits. Made on UDISE+ once the parents agree.' }),
  yesNo('family', 'apaarConsent', 'apaar_consent', 'Parents agreed to an APAAR ID', { help: 'Yes only with their signed form. It is their choice.' }),
]

const BEFORE_KEYS = new Set(['beforeStatus', 'beforeClass', 'beforeResult', 'beforePercent', 'beforeDays'])
/** Whether this answer can be written here, or belongs to another record. */
export const writable = (f: Field, p: Person) => f.column !== undefined && !(p.lastYear && BEFORE_KEYS.has(f.key))

export const cellsOf = (p: Person) => Object.fromEntries(FIELDS.map((f) => [f.key, f.show(p)]))

/** The questions UDISE+ would still be waiting for. */
export const missingOf = (p: Person) =>
  FIELDS.filter((f) => f.needed?.(p) && !f.show(p) && !(p.lastYear && BEFORE_KEYS.has(f.key))).map((f) => f.key)

/** What to put right before a name goes to CBSE, which prints it on certificates for life. */
export function cbseChecks(p: Person, sameName: boolean): string[] {
  const cells = cellsOf(p)
  const label = (key: string) => FIELDS.find((f) => f.key === key)!.label
  const out = ['gender', 'dateOfBirth', 'category', 'motherName'].filter((k) => !cells[k]).map((k) => `${label(k)} is missing.`)
  if (!cells.fatherName && !cells.guardianName) out.push('Father’s or guardian’s name is missing.')
  for (const [who, name] of [['Name', p.name], [label('motherName'), cells.motherName], [label('fatherName'), cells.fatherName], [label('guardianName'), cells.guardianName]] as const) {
    if (!name) continue
    if (/^(mr|mrs|ms|miss|smt|sri|shri|dr|late|master|km)\b/i.test(name)) out.push(`${who}: leave out titles such as Mr, Smt or Late.`)
    if (/(^|[\s.])(\p{L}|md|sk|kr)(?=$|[\s.])/iu.test(name)) out.push(`${who}: write short forms in full.`)
  }
  if (sameName) out.push('Another student in this class has the same name. Check each one’s date of birth and parents.')
  return out
}
