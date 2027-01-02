/** Mirrors the API contract. Kept hand-written and small rather than generated. */

export type RoleKey = 'superadmin' | 'admin' | 'accountant' | 'teacher' | 'student' | 'guardian'

export type Permission =
  | 'student.read' | 'student.write' | 'student.delete' | 'student.import'
  | 'staff.read' | 'staff.write' | 'enrolment.manage'
  | 'attendance.read' | 'attendance.mark' | 'attendance.correct'
  | 'fee.read' | 'fee.configure' | 'fee.collect' | 'fee.reverse' | 'fee.concession'
  | 'exam.read' | 'exam.configure' | 'exam.mark' | 'exam.moderate' | 'exam.publish'
  | 'notice.read' | 'notice.write' | 'homework.write' | 'report.read' | 'audit.read'
  | 'user.manage' | 'settings.manage'

export type CurrentUser = {
  id: string
  displayName: string
  email: string | null
  roles: RoleKey[]
  permissions: Permission[]
  mustChangePassword: boolean
  mfaEnabled: boolean
  mfaEnrolmentRequired: boolean
  scope: 'all' | 'sections' | 'enrolments'
}

export type LoginResponse = {
  user: { id: string; displayName: string; roles: RoleKey[] }
  mfaEnrolmentRequired: boolean
}

export type Student = {
  id: string
  admissionNo: string
  firstName: string
  lastName: string | null
  dateOfBirth: string | null
  gender: string | null
  status: 'active' | 'transferred' | 'withdrawn' | 'alumni'
  admissionDate: string | null
  rollNo: string | null
  sectionName: string | null
  className: string | null
}

export type StudentDetail = Student & {
  bloodGroup: string | null
  category: string | null
  addressLine: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  /** Missing from an older server. */
  photoId?: string | null
  /** Only present for callers permitted to see it. */
  medicalNotes?: string | null
}

export type Paginated<T> = {
  data: T[]
  page: number
  pageSize: number
  total: number
}

export type ClassToday = {
  sectionId: string
  className: string
  sectionName: string
  students: number
  marked: number
  present: number
  absent: number
  /** Theirs for today only, standing in for someone. */
  cover: boolean
}
export type MarksToEnter = {
  examId: string
  examName: string
  subjectName: string
  className: string
  sectionName: string
  left: number
}
export type Daybook = {
  date: string
  payments: {
    id?: string
    receiptNo: string
    amount: string
    method: string
    status: string
    studentName: string
    admissionNo: string
    collectedBy: string | null
  }[]
  byMethod: { method: string; total: string; count: number }[]
  totals: { collected: string; reversed: string }
}
export type FeeDue = {
  studentId: string
  name: string
  admissionNo: string
  className: string
  sectionName: string
  outstanding: string
  earliestDue: string
  overdue: boolean
  /** From here on, missing from a server that has not been updated yet. */
  sectionId?: string | null
  lateAmount?: string
  fine?: string
  daysLate?: number
  dueSoon?: boolean
  reminders?: boolean
  contactName?: string | null
  contactPhone?: string | null
  remindedOn?: string | null
  reminderResult?: 'sent' | 'waiting' | 'failed' | 'no_phone' | null
}
export type FineRule = { type: 'fixed' | 'per_day'; amount: string; max: string | null; graceDays: number }
export type AlertState = 'opened' | 'app' | 'whatsapp' | 'whatsapp_sent' | 'waiting' | 'no_phone' | 'failed'
export type AlertRow = {
  id: string
  kind: string
  name: string
  child: string | null
  phone: string | null
  state: AlertState
  /** Nobody in this family got it. */
  toCall: boolean
  problem: string | null
  at: string
  finishedAt: string | null
  goesAt: string
}
export type AlertLog = {
  date: string
  notice: { title: string } | null
  phoneAlerts: boolean
  whatsappOn: boolean
  total: number
  toCall: number
  waiting: number
  opened: number
  data: AlertRow[]
  noLogin: { studentId: string; child: string; className: string; name: string | null; phone: string | null }[]
}
export type AlertSettings = {
  quietFrom: string | null
  quietTo: string | null
  whatsappOn: boolean
  whatsappDailyLimit: number
  whatsappUsed: number
  whatsappKinds: string[]
  whatsappLanguage: 'en' | 'bn' | 'hi'
  phoneAlerts: boolean
  whatsappConnected: boolean
  whatsappReports: boolean
  canSwitchWhatsapp: boolean
  messages: { kind: string; text: Record<'en' | 'bn' | 'hi', string> }[]
}
export type ReminderPreview = {
  alertsOn: boolean
  /** From here to whatsappLeft, missing from a server that has not been updated yet. */
  byWhatsApp?: string[]
  whatsappMessage?: string | null
  whatsappLeft?: number
  message: { title: string; body: string } | null
  students: number
  ready: string[]
  noPhone: string[]
  remindedToday: string[]
  off: string[]
}
/** What changing a concession or a plan does to bills already sent. */
export type BillEffect = { bills: number; before: string; after: string; paidBills: number }
export type Concession = { id: string; name: string; type: 'percent' | 'fixed'; value: string; offered: boolean; students: number }
export type ConcessionInput = { name: string; type: 'percent' | 'fixed'; value: string; offered: boolean }
export type ConcessionGiven = {
  studentId: string
  name: string
  admissionNo: string
  className: string
  sectionName: string
  takenOff: string
  concessions: { name: string; type: 'percent' | 'fixed'; value: string; feeName: string | null; reason: string | null }[]
}
/** What a check, or an import, says about a file. */
export type ImportResult = {
  dryRun: boolean
  imported: number
  summary: { totalRows: number; validRows: number; problemRows: number }
  problems: { row: number; field: string; message: string }[]
  truncatedProblems: number
  /** Worth a look, but nothing that stops the import. */
  warnings?: { row: number; message: string }[]
}
export type OldDuesResult = ImportResult & { total: string; students: number; nothingOwed: number }
export type PlansResult = ImportResult & { plans: { name: string; className: string | null; total: string; payments: number; firstDue: string }[]; newFees: string[] }
export type OldDuesFile = { at: string; on: string; by: string | null; bills: number; total: string; paid: string; open: number }
/** A school year month by month. Each half only for those who may see it. */
export type Trends = {
  today: string
  year: { id: string; name: string; current: boolean }
  years: { id: string; name: string; current: boolean }[]
  fees: {
    collected: string
    months: { month: string; collected: string; payments: number; due: string; paid: string; unpaid: string }[]
    /** The same stretch of the year before, once there is one. */
    before: { name: string; collected: string; difference: string } | null
    /** As of today, every year's. Not for a year that is over. */
    unpaid: { total: string; late: string; parts: { late: 'not_due' | 'to_30' | 'to_90' | 'over_90'; amount: string; students: number }[] } | null
  } | null
  attendance: {
    percentage: number | null
    recent: number | null
    low: { below: number; students: number; of: number }
    months: { month: string; percentage: number | null; days: number }[]
    classes: { sectionId: string; name: string; percentage: number | null; recent: number | null; low: number; students: number }[]
  } | null
}
export type TakenBack = { students: number; bills: number; amount: string; kept: string[] }
export type StudentFees = {
  /** Missing from a server that has not been updated yet. */
  concessions?: { id: string; name: string; type: 'percent' | 'fixed'; value: string; feeName: string | null; reason: string | null; by: string | null; givenAt: string }[]
  student?: { name: string; admissionNo: string; className: string | null; sectionName: string | null; reminders: boolean }
  invoices: {
    id: string
    invoiceNo: string
    title?: string | null
    planId?: string | null
    planName?: string | null
    /** Brought in from before EduNova. */
    oldDue?: boolean
    dueDate: string
    late?: boolean
    status: string
    netAmount: string
    paidAmount: string
    balanceAmount: string
    concessionAmount: string
    fineAmount: string
    /** The part of the fine not paid yet. */
    fineToPay?: string
    fineGrowing?: boolean
    waivers?: { amount: string; reason: string; on: string; by: string | null; stopsFine: boolean }[] | null
  }[]
  payments: { id: string; receiptNo: string; paidOn: string; amount: string; method: string; status: string; reversalReason: string | null }[]
  totals: { billed: string; paid: string; outstanding: string }
}

export type DashboardSummary = {
  /** The school's calendar day, YYYY-MM-DD. */
  today: string
  attendance: {
    sectionsTotal: number
    sectionsMarked: number
    present: number
    absent: number
    other: number
  } | null
  holiday: { name: string } | null
  classes: ClassToday[]
  /** Filled for teachers only. */
  marksToEnter: MarksToEnter[]
  /** Money as strings; never parse into floats for arithmetic. */
  fees: {
    collectedToday: string
    paymentsToday: number
    outstanding: string
    overdueStudents: number
  } | null
  school: { name: string } | null
  session: { name: string; startDate: string; endDate: string } | null
  students: { total: number; active: number } | null
  staff: { total: number } | null
  sections: { total: number } | null
  availableModules: string[]
  /** Missing from a server that has not been updated yet. */
  coverNeeded?: OpenCover[]
  /** For whoever keeps the staff register. Missing from an older server. */
  staffToday?: { total: number; marked: number; present: number; away: { name: string; leave: boolean }[]; holiday: boolean } | null
  /** Lesson plans to read, for the office. Missing from an older server. */
  plansWaiting?: number
}

// ---------------------------------------------------------------- school

export type ClassLevel = { id: string; name: string; code: string | null; sortOrder: number; sectionCount: number }
export type Section = {
  id: string
  name: string
  capacity: number | null
  classId: string
  className: string
  sessionId: string
  classTeacherId: string | null
  classTeacherName: string | null
  studentCount: number
}
export type Subject = { id: string; name: string; code: string | null; kind: string }
export type AcademicSession = {
  id: string
  name: string
  startDate: string
  endDate: string
  isCurrent: boolean
  status: string
}
export type Enrolment = {
  id: string
  rollNo: string | null
  status: string
  enrolledOn: string
  sectionId: string
  sectionName: string
  className: string
  sessionName: string
  isCurrent: boolean
}

// ------------------------------------------------------------ attendance

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'half_day' | 'leave' | 'excused'

export type RegisterStudent = {
  enrolmentId: string
  studentId: string
  name: string
  admissionNo: string
  rollNo: string | null
  status: AttendanceStatus | null
  remarks: string | null
  markedAt: string | null
  markedBy: string | null
  needsCorrection: boolean
}

export type Register = {
  section: { id: string; name: string; className: string; sessionName: string }
  date: string
  holiday: { name: string } | null
  canMark: boolean
  canCorrect: boolean
  editWindowHours: number
  students: RegisterStudent[]
  summary: Record<AttendanceStatus | 'unmarked', number>
}

export type AttendanceReport = {
  from: string
  to: string
  daysRecorded: number
  students: {
    enrolmentId: string
    name: string
    rollNo: string | null
    present: number
    absent: number
    late: number
    halfDay: number
    leave: number
    excused: number
    markedDays: number
    percentage: number | null
  }[]
}

export type Holiday = { id: string; date: string; name: string; appliesTo: string }

// ----------------------------------------------------------------- staff

export type StaffSummary = {
  id: string
  employeeNo: string
  firstName: string
  lastName: string | null
  designation: string | null
  isTeaching: boolean
  status: string
  phone: string | null
  email: string | null
  hasAccount: boolean
  sectionCount: number
}

export type StaffDetail = {
  id: string
  employeeNo: string
  firstName: string
  lastName: string | null
  designation: string | null
  department: string | null
  isTeaching: boolean
  phone: string | null
  email: string | null
  joinDate: string | null
  status: string
  userId: string | null
  accountEmail: string | null
  accountStatus: string | null
  assignments: { id: string; sectionId: string; sectionName: string; className: string; subjectId: string; subjectName: string }[]
  classTeacherOf: { id: string; name: string; className: string }[]
}

export type Guardian = {
  id: string
  firstName: string
  lastName: string | null
  phone: string
  altPhone: string | null
  email: string | null
  relation: 'father' | 'mother' | 'guardian' | 'other'
  isPrimaryContact: boolean
  whatsappAlerts?: boolean
}

// ----------------------------------------------------- timetable, leave

export type Period = { id: string; name: string; startTime: string; endTime: string }

export type TimetableEntry = {
  id: string
  weekday: number
  periodId: string
  periodName: string
  startTime: string
  endTime: string
  subjectId: string
  subjectName: string
  staffId: string | null
  staffName: string | null
}

type Lesson = {
  id: string
  periodName: string
  startTime: string
  endTime: string
  subjectName: string
  sectionId: string
  className: string
  sectionName: string
}
export type MyTimetable = {
  today: string
  entries: (Lesson & { weekday: number })[]
  covers: (Lesson & { date: string; insteadOf: string | null })[]
}

/** A day with classes whose teacher is away and nobody to take them yet. */
export type OpenCover = { date: string; periods: number; away: string }

export type CoverDay = {
  date: string
  holiday: string | null
  data: {
    entryId: string
    periodName: string
    startTime: string
    className: string
    sectionName: string
    subjectName: string
    awayName: string
    coverId: string | null
    coverName: string | null
    free: { id: string; name: string }[]
  }[]
}

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'
export type Leave = {
  id: string
  fromDate: string
  toDate: string
  reason: string
  status: LeaveStatus
  decisionNote: string | null
  decidedBy: string | null
}
export type StaffLeave = Leave & { staffId: string; staffName: string; designation: string | null }

// ---------------------------------------------------------- lesson plans

export type PlanStatus = 'draft' | 'sent' | 'approved' | 'returned'
export type LessonPlan = {
  id: string
  weekStart: string
  topic: string
  how: string
  status: PlanStatus
  /** Sent back with the answer, so nobody approves words they have not read. */
  version: number
  note: string | null
  writtenBy: string
  reviewedBy: string | null
}
type Taught = { className: string; sectionName: string; subjectName: string }
export type MyPlanRow = Taught & {
  sectionId: string
  subjectId: string
  /** Each week, from the timetable. */
  periods: number
  before: { weekStart: string; topic: string } | null
  plan: LessonPlan | null
}
export type MyPlans = { today: string; week: string; thisWeek: string; canWrite: boolean; data: MyPlanRow[] }
export type SchoolPlans = {
  today: string
  week: string
  thisWeek: string
  waiting: (LessonPlan & Taught)[]
  data: (Taught & { sectionId: string; subjectId: string; teachers: string; plan: LessonPlan | null })[]
}

// -------------------------------------------------------------- homework

export type Attachment = { id: string; name: string; type: string; size: number }

export type HomeworkOption = { sectionId: string; className: string; sectionName: string; subjectId: string; subjectName: string }

export type Homework = {
  id: string
  title: string
  body: string
  dueDate: string
  createdBy: string | null
  sectionId: string
  className: string
  sectionName: string
  subjectId: string
  subjectName: string
  canEdit: boolean
  files: Attachment[]
  seenCount: number
  studentCount: number
}

// ------------------------------------------------------------------ fees

export type FeeHead = { id: string; name: string }
export type FeePlan = {
  id: string
  name: string
  classLevelId: string | null
  className: string | null
  dueDate: string | null
  totalAmount: string
  assignedCount: number
  items: { name: string; amount: string }[]
  /** `items` is missing from a server that has not been updated yet. */
  instalments?: { name: string; dueDate: string; amount: string; items?: { feeHeadId: string; amount: string }[] }[]
}
export type OnlineFee = {
  id: string
  status: 'created' | 'paid'
  amount: string
  convenienceFee: string
  gatewayPaymentId: string | null
  unallocatedAmount: string
  lastError: string | null
  createdAt: string
  paidAt: string | null
  receiptNo: string | null
  receiptStatus: string | null
  studentName: string
  admissionNo: string
  needsAttention: boolean
}
export type OnlineFeeSettings = {
  enabled: boolean
  linkedAccountId: string | null
  convenienceFee: string
  mode: 'off' | 'test' | 'live'
  working: boolean
  canEdit: boolean
}

// ------------------------------------------------- a parent's own children

export type Child = {
  studentId: string
  firstName: string
  lastName: string | null
  className: string | null
  sectionName: string | null
  rollNo: string | null
}
export type ChildHomework = {
  id: string
  title: string
  body: string
  dueDate: string
  subjectName: string
  setBy: string | null
  seen: boolean
  files: Attachment[]
}
export type ChildToday = {
  today: string
  weekStart: string
  attendance: { status: AttendanceStatus; markedAt: string; markedBy: string | null } | null
  week: { date: string; status: AttendanceStatus }[]
  nextDue: { dueDate: string; balance: number } | null
  totalDue: number
  homework: ChildHomework[]
}
export type ChildBill = { invoiceId: string; invoiceNo: string; title: string | null; dueDate: string; late: boolean; balance: number; fine?: number }
export type ChildFees = {
  dueNow: ChildBill[]
  upcoming: ChildBill[]
  /** `id` opens the printable receipt; an older server does not send it. */
  receipts: { id?: string; receiptNo: string; paidOn: string; amount: number; method: string }[]
  onlinePayment?: boolean
  convenienceFee?: number
  testMode?: boolean
}
export type ReceiptPaper = {
  school: { name: string; phone: string | null; address: string | null; board: string | null; affiliationNo: string | null; udiseCode: string | null }
  receiptNo: string
  paidOn: string
  sessionName: string
  amount: string
  method: string
  referenceNo: string | null
  receivedBy: string | null
  online: boolean
  convenienceFee: string | null
  test: boolean
  student: { id: string; name: string; admissionNo: string; rollNo: string | null; className: string; sectionName: string; guardianName: string | null }
  lines: { title: string | null; invoiceNo: string; amount: string }[]
  unallocated: string | null
  cancelled: { number: string; on: string; reason: string } | null
}
export type ChildResult = {
  examId: string
  name: string
  sessionName: string
  className: string
  obtained: number
  maxMarks: number
  percentage: number | null
  grade: string | null
  outcome: string | null
  subjects: { name: string; obtained: number | null; maxMarks: number; passMarks: number | null; absent: boolean }[]
}
export type PaymentOrder = {
  id: string
  orderId: string
  keyId: string
  amount: number
  convenienceFee: number
  totalPaise: number
  testMode: boolean
}
export type PaymentState = {
  id: string
  status: 'paid' | 'pending' | 'failed'
  amount: number
  convenienceFee: number
  receiptNo: string | null
  message: string | null
}

export type PromotionPlan = {
  source: { label: string; sessionName: string } | null
  target: { label: string; sessionName: string } | null
  students: { enrolmentId: string; studentId: string; name: string; rollNo: string | null }[]
  blockers: string[]
}

export type SchoolProfile = {
  name: string
  phone: string | null
  address?: string | null
  board?: string | null
  affiliationNo?: string | null
  udiseCode?: string | null
}

export type CertificateKind = 'transfer' | 'bonafide'
type FamilyNames = { fatherName: string; motherName: string; guardianName: string }
type TransferDetails = {
  nationality: string; category: string; penNo: string; admissionClass: string; subjects: string; lastResult: string
  promotion: 'during' | 'yes' | 'no'
  attendance: string; appliedOn: string; leavingOn: string; reason: string; conduct: string; remarks: string
  extra: { label: string; value: string }[]
}
export type CertificateInput = ({ kind: 'transfer' } & FamilyNames & TransferDetails) | ({ kind: 'bonafide'; purpose: string } & FamilyNames)

export type Certificate = {
  id: string
  kind: CertificateKind
  number: string
  issuedOn: string
  issuedBy: string
  studentId: string
  studentName: string
  admissionNo: string
  cancelled: boolean
  cancelReason: string | null
}
/** As it was printed, whatever the records say now. */
export type CertificatePaper = Certificate & {
  details: FamilyNames & Partial<TransferDetails> & {
    school: SchoolProfile
    studentName: string; admissionNo: string; dateOfBirth: string; admissionDate: string | null
    className: string; sectionName: string; sessionName: string
    purpose?: string
  }
}
export type CertificateStart = FamilyNames & {
  today: string
  student: { id: string; name: string; admissionNo: string; dateOfBirth: string | null; admissionDate: string | null; status: string; category: string | null; nationality: string | null; /** Missing from an older server. */ pen?: string | null }
  place: { className: string; sectionName: string; sessionName: string; isCurrent: boolean } | null
  subjects: string[]
  lastExam: { name: string; outcome: string } | null
  attendance: { attended: number; days: number } | null
  due: string
}
export type StudentCard = {
  id: string; name: string; admissionNo: string; rollNo: string | null; className: string; sectionName: string; sessionName: string
  dateOfBirth: string | null; bloodGroup: string | null; address: string; parentName: string | null; parentPhone: string | null; photoId: string | null
}

export type ExamPaper = {
  id: string
  name: string
  date: string | null
  startTime: string | null
  durationMin: number | null
  theoryMax: number
  practicalMax: number
  objectiveMax: number
  totalMax: number
  passMarks: number
}
export type CardStudent = {
  enrolmentId: string
  name: string
  rollNo: string | null
  admissionNo: string
  dateOfBirth: string | null
  sectionName: string
  classTeacher: string | null
  guardianName: string | null
  /** The rest is on report cards only. */
  marks?: {
    paperId: string
    absent: boolean
    grade: string | null
    theory: number | null
    practical: number | null
    objective: number | null
    total: number
  }[]
  result?: { obtained: number; maxMarks: number; percentage: number | null; grade: string | null; rank: number | null; outcome: string }
  attendance?: { attended: number; days: number } | null
}
/** Everything printed on a class's report cards or admit cards. */
export type ExamCards = {
  school: { name: string; address: string | null; phone: string | null }
  sessionName: string
  exam: { id: string; name: string; status: string; className: string; publishedOn: string | null }
  papers: ExamPaper[]
  scale: { grade: string; from: number }[]
  students: CardStudent[]
}

export type ExamRow = {
  id: string
  name: string
  status: string
  className: string
  subjectCount: number
  /** Only for those who can close or publish an exam. */
  marksMissing?: number
  marksEntered?: number
}

// ------------------------------------------------------ staff attendance

export type StaffStatus = 'present' | 'late' | 'half_day' | 'absent' | 'leave'
export type StaffMark = {
  staffId: string
  name: string
  employeeNo: string
  designation: string | null
  status: StaffStatus | null
  checkIn: string | null
  checkOut: string | null
  note: string | null
  markedBy: string | null
  /** Leave was approved for this day. */
  onLeave: boolean
  /** Marked so long ago that changing it needs a reason. */
  needsReason: boolean
}
export type StaffDay = { date: string; today: string; holiday: string | null; editWindowHours: number; data: StaffMark[] }
export type StaffCount = { present: number; late: number; halfDay: number; absent: number; leave: number; /** Half days count as half. */ worked: number }
type MonthHead = { month: string; today: string; holidays: { date: string; name: string }[] }
export type StaffMonth = MonthHead & {
  daysMarked: number
  data: (StaffCount & { staffId: string; name: string; employeeNo: string; designation: string | null; missed: number; days: Record<string, StaffStatus> })[]
}
export type MyStaffMonth = MonthHead & StaffCount & {
  onStaff: boolean
  data: { date: string; status: StaffStatus; checkIn: string | null; checkOut: string | null; note: string | null }[]
}

// ---------------------------------------------------- government records

export type GovernmentField = {
  key: string
  label: string
  /** The question's number on the UDISE+ form. */
  ref?: string
  group: 'student' | 'family' | 'school'
  choices?: [code: number, label: string][]
  date?: true
  help?: string
  editable: boolean
}
export type GovernmentStudent = {
  id: string
  name: string
  className: string
  sectionName: string
  cells: Record<string, string>
  /** Fields UDISE+ would still be waiting for. */
  missing: string[]
  /** Answered by another record, so not typed here. */
  locked: string[]
}
export type GovernmentClass = { sectionId: string; className: string; sectionName: string; students: number; ready: number; withoutPen: number; cbse: boolean }
export type GovernmentSaved = {
  dryRun: boolean
  saved: number
  students: number
  answers: number
  problemRows: number
  problems: { row: number; field: string; message: string }[]
  truncatedProblems: number
  warnings: { row: number; message: string }[]
}

// ---------------------------------------------------------- change history

export type HistoryPart = { text: string; about: string; more: number }
export type HistorySave = { at: string; byId: string | null; by: string; role: string | null; canOpen: boolean; parts: HistoryPart[] }
export type HistoryPage = {
  student: { id: string; name: string } | null
  areas: { key: string; label: string }[]
  people: { id: string; name: string }[]
  next: string | null
  data: HistorySave[]
}
export type HistoryChange = { label: string; before: string | null; after: string | null; hidden?: true }
export type HistoryRecord = { id: string; verb: 'insert' | 'update' | 'delete'; text: string; about: string; changes: HistoryChange[] }
export type HistoryFilters = { what?: string; who?: string; day?: string; studentId?: string }
