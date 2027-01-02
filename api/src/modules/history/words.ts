import { FIELDS } from '../government/fields.js'

/**
 * The history in the school's words. The database keeps whole rows, before and
 * after; this says what each table is called, what to leave out and how a
 * value reads. A table not listed here still shows, under its plain name.
 */
export type Verb = 'insert' | 'update' | 'delete'
type Thing = {
  area: string
  one: string
  many: string
  /** What tells one record from another: columns of its row, or "name". */
  title: string[]
  added?: string
}
const thing = (area: string, one: string, many: string, title: string[], added?: string): Thing => ({ area, one, many, title, ...(added ? { added } : {}) })

export const AREAS: [string, string][] = [
  ['students', 'Students and parents'],
  ['fees', 'Fees'],
  ['marks', 'Exams and marks'],
  ['attendance', 'Attendance and leave'],
  ['staff', 'Staff and their sign-ins'],
  ['teaching', 'Homework, lesson plans and notices'],
  ['school', 'School setup and timetable'],
]

/** In order of weight: the first one leads when a save touches several. */
export const THINGS: Record<string, Thing> = {
  payment: thing('fees', 'payment', 'payments', ['enrolment_id', 'receipt_no', 'amount'], 'taken'),
  payment_reversal: thing('fees', 'payment reversal', 'payment reversals', ['payment_id']),
  fine_waiver: thing('fees', 'fine waiver', 'fine waivers', ['invoice_id']),
  online_payment: thing('fees', 'online payment', 'online payments', ['enrolment_id', 'amount'], 'started'),
  student: thing('students', 'student', 'students', ['name', 'admission_no']),
  certificate: thing('students', 'certificate', 'certificates', ['student_id', 'certificate_no'], 'issued'),
  guardian: thing('students', 'parent', 'parents', ['name']),
  student_guardian: thing('students', 'parent’s link to a child', 'parents’ links to children', ['student_id', 'guardian_id']),
  enrolment: thing('students', 'place in a class', 'places in a class', ['student_id', 'section_id']),
  mark: thing('marks', 'mark', 'marks', ['enrolment_id', 'exam_subject_id']),
  exam: thing('marks', 'exam', 'exams', ['name', 'class_level_id']),
  exam_subject: thing('marks', 'exam paper', 'exam papers', ['subject_id', 'exam_id']),
  exam_term: thing('marks', 'exam term', 'exam terms', ['name']),
  grading_scheme: thing('marks', 'grade scale', 'grade scales', ['name']),
  grade_band: thing('marks', 'grade', 'grades', ['grade']),
  attendance_correction: thing('attendance', 'correction', 'corrections', ['attendance_record_id']),
  attendance_record: thing('attendance', 'attendance mark', 'attendance marks', ['enrolment_id', 'date'], 'made'),
  staff_attendance: thing('attendance', 'staff attendance mark', 'staff attendance marks', ['staff_id', 'date'], 'made'),
  leave_request: thing('attendance', 'leave request', 'leave requests', ['enrolment_id', 'staff_id', 'from_date'], 'sent'),
  staff: thing('staff', 'staff member', 'staff members', ['name', 'employee_no']),
  app_user: thing('staff', 'sign-in account', 'sign-in accounts', ['display_name']),
  user_role: thing('staff', 'role', 'roles', ['user_id', 'role_id'], 'given'),
  notice: thing('teaching', 'notice', 'notices', ['title'], 'written'),
  homework: thing('teaching', 'homework', 'pieces of homework', ['title', 'section_id'], 'set'),
  lesson_plan: thing('teaching', 'lesson plan', 'lesson plans', ['topic', 'section_id', 'subject_id'], 'written'),
  notice_audience: thing('teaching', 'group a notice is for', 'groups a notice is for', ['notice_id']),
  student_concession: thing('fees', 'concession for a student', 'concessions for students', ['enrolment_id', 'concession_id'], 'given'),
  concession: thing('fees', 'kind of concession', 'kinds of concession', ['name']),
  fee_structure: thing('fees', 'fee plan', 'fee plans', ['name', 'class_level_id']),
  fee_head: thing('fees', 'kind of fee', 'kinds of fee', ['name']),
  fine_rule: thing('fees', 'late fine rule', 'late fine rules', ['name']),
  invoice: thing('fees', 'bill', 'bills', ['enrolment_id', 'invoice_no']),
  fee_assignment: thing('fees', 'fee plan for a student', 'fee plans for students', ['enrolment_id', 'fee_structure_id'], 'given'),
  fee_instalment: thing('fees', 'instalment', 'instalments', ['name', 'fee_structure_id']),
  fee_structure_item: thing('fees', 'amount in a fee plan', 'amounts in a fee plan', ['fee_head_id', 'fee_instalment_id']),
  online_payment_setting: thing('fees', 'online payment setting', 'online payment settings', []),
  branch: thing('school', 'school detail', 'school details', ['name']),
  tenant: thing('school', 'school detail', 'school details', ['name']),
  academic_session: thing('school', 'school year', 'school years', ['name']),
  class_level: thing('school', 'class', 'classes', ['name']),
  section: thing('school', 'section', 'sections', ['class_level_id', 'name']),
  subject: thing('school', 'subject', 'subjects', ['name']),
  class_subject: thing('school', 'subject for a class', 'subjects for classes', ['class_level_id', 'subject_id']),
  teaching_assignment: thing('school', 'teacher’s class', 'teachers’ classes', ['staff_id', 'section_id', 'subject_id']),
  timetable_entry: thing('school', 'timetable lesson', 'timetable lessons', ['section_id', 'weekday', 'period_id']),
  substitution: thing('school', 'cover lesson', 'cover lessons', ['timetable_entry_id', 'date', 'staff_id']),
  period: thing('school', 'period', 'periods', ['name']),
  holiday: thing('school', 'holiday', 'holidays', ['name', 'date']),
  alert_setting: thing('school', 'alert setting', 'alert settings', []),
}
const plain = (s: string) => s.replace(/_/g, ' ')
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const thingOf = (type: string): Thing => THINGS[type] ?? thing('school', plain(type), plain(type), ['name'])
export const weightOf = (type: string) => { const i = Object.keys(THINGS).indexOf(type); return i < 0 ? 999 : i }

export function sentence(type: string, verb: Verb, n: number): string {
  const t = thingOf(type)
  const done = verb === 'insert' ? (t.added ?? 'added') : verb === 'update' ? 'changed' : 'removed'
  return n === 1 ? `${capital(t.one)} ${done}` : `${n.toLocaleString('en-IN')} ${t.many} ${done}`
}

/** What has no row behind it: signing in, and opening or downloading private details. */
export const SIGN_INS: Record<string, string> = {
  login: 'Signed in',
  login_failed: 'Sign-in failed',
  login_code_sent: 'Sign-in code sent',
  logout: 'Signed out',
  logout_all: 'Signed out on every device',
  password_changed: 'Password changed',
  password_reset_requested: 'New password asked for',
  password_reset_completed: 'New password set',
  mfa_enrolled: 'Authenticator app added',
  mfa_app_changed: 'Authenticator app changed',
  mfa_failed: 'Wrong authenticator code',
}
export const PRIVATE: Record<string, string> = { sensitive_read: 'Private details opened', export: 'List downloaded' }

/** The housekeeping of a row: who and when is the entry itself. A change to these alone is not news. */
export const QUIET = [
  'id', 'tenant_id', 'session_id', 'branch_id', 'user_id', 'created_at', 'updated_at', 'sort_order', 'sequence', 'version', 'photo_path', 'attachment_path',
  'created_by', 'entered_by', 'entered_at', 'marked_by', 'marked_at', 'moderated_by', 'moderated_at', 'granted_by', 'granted_at', 'written_by', 'requested_by',
  'issued_by', 'collected_by', 'decided_by', 'decided_at', 'reviewed_by', 'reviewed_at', 'corrected_by', 'corrected_at', 'reversed_by', 'reversed_at', 'waived_by',
  'approved_by', 'approved_at', 'cancelled_by', 'cancelled_at', 'published_by', 'published_at', 'sent_at', 'assigned_by', 'assigned_at', 'started_by', 'paid_at',
  'failed_login_count', 'locked_until', 'last_login_at', 'last_login_ip', 'gateway_order_id', 'gateway_payment_id', 'linked_account_id', 'last_error',
]

/** Said to have changed, never shown: reading these is logged where they are shown. */
const PRIVATE_COLUMNS = new Set(['medical_notes', 'special_needs', 'impairment', 'disability_certificate', 'disability_percent'])

const LABELS: Record<string, string> = {
  first_name: 'First name', last_name: 'Last name', admission_no: 'Admission number', roll_no: 'Roll number', employee_no: 'Staff number', receipt_no: 'Receipt number',
  invoice_no: 'Bill number', certificate_no: 'Certificate number', reference_no: 'Reference number', phone: 'Mobile number', alt_phone: 'Other number', postal_code: 'PIN code',
  address_line: 'Address', city: 'Town or village', pen: 'PEN', apaar_id: 'APAAR ID', udise_code: 'UDISE code', affiliation_no: 'Affiliation number', theory_max: 'Full marks, theory',
  practical_max: 'Full marks, practical', objective_max: 'Full marks, objective', total_max: 'Full marks', total_marks: 'Marks', mfa_enabled: 'Two-step sign-in', is_current: 'Current year',
  must_change_password: 'Must set a new password', how: 'How', is_teaching: 'Teaches', whatsapp_on: 'WhatsApp alerts', whatsapp_alerts: 'WhatsApp alerts', gross_amount: 'Amount before changes',
  net_amount: 'Amount to pay', fine_amount: 'Late fine', concession_amount: 'Concession', class_teacher_id: 'Class teacher', promoted_to_id: 'Moved to', needs_review: 'Needs a look',
  is_primary: 'Main school', is_primary_contact: 'First to call', is_emergency_contact: 'Emergency contact', is_consent_giver: 'Gives consent', class_level_id: 'Class', grade: 'Grade',
  review_note: 'Principal’s note', decision_note: 'Note', date_of_birth: 'Date of birth', stops_fine: 'Fine stops', exam_subject_id: 'Paper', enrolment_id: 'Student',
}
const fieldOf = new Map(FIELDS.flatMap((f) => (f.column ? [[f.column as string, f] as const] : [])))
export const labelOf = (type: string, column: string) =>
  LABELS[column] ?? (type === 'student' ? fieldOf.get(column)?.label : undefined) ?? capital(plain(column.replace(/^is_|_id$/g, '')))

const MONEY = new Set(['amount', 'gross_amount', 'net_amount', 'fine_amount', 'concession_amount', 'unallocated_amount', 'convenience_fee', 'max_amount', 'fine_max'])
const WORDS = new Set(['status', 'method', 'kind', 'gender', 'relation', 'subject_type', 'applies_to', 'employment_type', 'charge_type', 'discount_type', 'priority', 'previous_status', 'new_status', 'fine_type', 'audience_type'])
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Which list of names an id belongs to. */
export const REFERS: Record<string, string> = {
  student_id: 'student', enrolment_id: 'enrolment', promoted_to_id: 'enrolment', staff_id: 'staff', class_teacher_id: 'staff', user_id: 'user', section_id: 'section',
  class_level_id: 'class_level', subject_id: 'subject', exam_id: 'exam', exam_subject_id: 'exam_subject', exam_term_id: 'exam_term', grading_scheme_id: 'grading_scheme',
  invoice_id: 'invoice', payment_id: 'payment', fee_head_id: 'fee_head', fee_structure_id: 'fee_structure', fee_instalment_id: 'fee_instalment', concession_id: 'concession',
  role_id: 'role', period_id: 'period', guardian_id: 'guardian', notice_id: 'notice', timetable_entry_id: 'timetable_entry', attendance_record_id: 'attendance_record',
}
export type Names = Map<string, string>
export type Data = Record<string, unknown>

/** A value as a person would write it, or null when there is nothing to show. */
export function valueOf(type: string, column: string, value: unknown, names: Names, timeZone: string): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (REFERS[column]) return names.get(String(value)) ?? 'No longer in the records'
  if (column.endsWith('_id') && column !== 'apaar_id') return null
  const choice = type === 'student' ? fieldOf.get(column)?.choices?.find(([code]) => String(code) === String(value)) : undefined
  if (choice) return choice[1]
  if (column === 'weekday') return DAYS[Number(value)] ?? String(value)
  if (MONEY.has(column)) return `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: Number(value) % 1 ? 2 : 0 })}`
  if (Array.isArray(value)) return value.length ? value.map((v) => capital(plain(String(v)))).join(', ') : null
  if (typeof value === 'object') return null
  const text = String(value)
  if (WORDS.has(column)) return text === 'upi' ? 'UPI' : capital(plain(text))
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return new Date(`${text}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  if (/^\d{4}-\d\d-\d\dT/.test(text)) return new Date(text).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })
  if (/^\d\d:\d\d:\d\d$/.test(text)) return text.slice(0, 5)
  return text.length > 400 ? `${text.slice(0, 400)}…` : text
}

export function titleOf(type: string, row: Data, names: Names, timeZone: string): string {
  return thingOf(type).title
    .map((c) => (c === 'name' && row.first_name ? [row.first_name, row.last_name].filter(Boolean).join(' ') : valueOf(type, c, row[c], names, timeZone)))
    .filter(Boolean)
    .join(', ')
}

export type Change = { label: string; before: string | null; after: string | null; hidden?: true }

export function changesOf(type: string, verb: Verb, before: Data | null, after: Data | null, names: Names, timeZone: string): Change[] {
  const skip = new Set([...QUIET, 'deleted_at', ...(verb === 'update' ? [] : [...thingOf(type).title, ...(thingOf(type).title.includes('name') ? ['first_name', 'last_name'] : [])])])
  const columns = Object.keys({ ...before, ...after }).filter((c) => !skip.has(c))
  return columns.flatMap((column) => {
    const was = before?.[column] ?? null
    const is = after?.[column] ?? null
    if (JSON.stringify(was) === JSON.stringify(is)) return []
    const label = labelOf(type, column)
    if (PRIVATE_COLUMNS.has(column)) return [{ label, before: null, after: null, hidden: true as const }]
    const shown = { label, before: valueOf(type, column, was, names, timeZone), after: valueOf(type, column, is, names, timeZone) }
    return shown.before === shown.after ? [] : [shown]
  })
}

/** A short word on an event: whose sign-in, or which list. */
export function eventDetail(detail: Data | null): string {
  if (!detail) return ''
  const reasons: Record<string, string> = { unknown_email: 'email not known', bad_code: 'wrong code', no_live_code: 'code too old', bad_password: 'wrong password', locked: 'account locked' }
  return [
    typeof detail.what === 'string' ? capital(detail.what) : '',
    typeof detail.year === 'string' ? detail.year : '',
    typeof detail.students === 'number' ? `${detail.students} ${detail.students === 1 ? 'student' : 'students'}` : '',
    typeof detail.reason === 'string' ? (reasons[detail.reason] ?? plain(detail.reason)) : '',
    typeof detail.phoneEnding === 'string' ? `number ending ${detail.phoneEnding}` : '',
  ].filter(Boolean).join(', ')
}
