import { api } from './client'
import type {
  AcademicSession,
  AlertLog,
  AlertSettings,
  Attachment,
  AttendanceReport,
  Child,
  BillEffect,
  ChildFees,
  Concession,
  ConcessionGiven,
  ConcessionInput,
  ChildHomework,
  ChildResult,
  ReceiptPaper,
  ChildToday,
  ClassLevel,
  CoverDay,
  CurrentUser,
  DashboardSummary,
  Daybook,
  Enrolment,
  ExamCards,
  ExamRow,
  FeeDue,
  FeeHead,
  FeePlan,
  FineRule,
  Guardian,
  Holiday,
  Homework,
  HomeworkOption,
  Leave,
  LoginResponse,
  MyStaffMonth,
  MyTimetable,
  OnlineFee,
  OnlineFeeSettings,
  OpenCover,
  Paginated,
  PaymentOrder,
  PaymentState,
  Period,
  PromotionPlan,
  Register,
  ReminderPreview,
  SchoolProfile,
  Certificate,
  CertificateInput,
  CertificateKind,
  GovernmentClass,
  GovernmentField,
  GovernmentSaved,
  GovernmentStudent,
  HistoryFilters,
  HistoryPage,
  HistoryRecord,
  CertificatePaper,
  CertificateStart,
  StudentCard,
  Section,
  StaffDay,
  StaffDetail,
  StaffLeave,
  StaffMonth,
  StaffStatus,
  StaffSummary,
  Student,
  StudentDetail,
  StudentFees,
  ImportResult,
  OldDuesFile,
  OldDuesResult,
  PlansResult,
  TakenBack,
  Trends,
  Subject,
  TimetableEntry,
  MyPlans,
  SchoolPlans,
} from './types'

export const auth = {
  login: (email: string, password: string, totp?: string) =>
    api.post<LoginResponse>('/auth/login', { email, password, ...(totp ? { totp } : {}) }),

  /** Sends a 6-digit sign-in code to the number on WhatsApp. */
  otpRequest: (phone: string) => api.post<{ ok: true; message: string }>('/auth/otp/request', { phone }),

  otpVerify: (phone: string, code: string, totp?: string) =>
    api.post<LoginResponse>('/auth/otp/verify', { phone, code, ...(totp ? { totp } : {}) }),

  logout: () => api.post<{ ok: true }>('/auth/logout'),
  logoutAll: () => api.post<{ ok: true }>('/auth/logout-all'),

  me: () => api.get<CurrentUser>('/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    api.post<{ ok: true; message: string }>('/auth/change-password', {
      currentPassword,
      newPassword,
    }),

  forgotPassword: (email: string) =>
    api.post<{ ok: true; message: string }>('/auth/forgot-password', { email }),

  resetPassword: (token: string, newPassword: string) =>
    api.post<{ ok: true; message: string }>('/auth/reset-password', { token, newPassword }),

  /** `code`: from the current app, or a recovery code. Only needed to move to a new app. */
  mfaBegin: (code?: string) => api.post<{ secret: string; otpauthUri: string }>('/auth/mfa/begin', { code }),

  mfaConfirm: (code: string, newApp = false) =>
    api.post<{ ok: true; recoveryCodes: string[] }>('/auth/mfa/confirm', { code, newApp }),
}

export type StudentQuery = {
  q?: string
  status?: string
  sectionId?: string
  page?: number
  pageSize?: number
}

export type StudentInput = {
  admissionNo: string
  firstName: string
  lastName?: string
  dateOfBirth?: string
  gender?: string
  bloodGroup?: string
  category?: string
  addressLine?: string
  city?: string
  state?: string
  postalCode?: string
  admissionDate?: string
  medicalNotes?: string
}

export const students = {
  list: (query: StudentQuery = {}) => api.get<Paginated<Student>>('/students', query),
  get: (id: string) => api.get<StudentDetail>(`/students/${id}`),
  create: (input: StudentInput) => api.post<{ id: string; admissionNo: string }>('/students', input),
  update: (id: string, input: Partial<StudentInput>) =>
    api.patch<{ id: string; updated: boolean }>(`/students/${id}`, input),
  withdraw: (id: string) => api.delete<{ id: string; status: string }>(`/students/${id}`),
  setPhoto: (id: string, photo: Blob) => api.post<{ photoId: string }>(`/students/${id}/photo`, photo),
  removePhoto: (id: string) => api.delete<{ id: string }>(`/students/${id}/photo`),
}

export const certificates = {
  list: (query: { kind?: CertificateKind; q?: string; page?: number }) => api.get<Paginated<Certificate>>('/certificates', query),
  get: (id: string) => api.get<CertificatePaper>(`/certificates/${id}`),
  forStudent: (studentId: string) => api.get<{ data: Certificate[] }>(`/students/${studentId}/certificates`),
  start: (studentId: string) => api.get<CertificateStart>(`/students/${studentId}/certificates/new`),
  issue: (studentId: string, input: CertificateInput) => api.post<{ id: string; number: string }>(`/students/${studentId}/certificates`, input),
  cancel: (id: string, reason: string) => api.post<{ id: string }>(`/certificates/${id}/cancel`, { reason }),
  idCards: (query: { sectionId?: string; studentId?: string }) => api.get<{ school: SchoolProfile; data: StudentCard[] }>('/id-cards', query),
}

export const government = {
  classes: () => api.get<{ form: string; fields: GovernmentField[]; school: SchoolProfile; data: GovernmentClass[] }>('/government'),
  /** [file] when it is for a copy to keep, which the school's records note. */
  students: (sectionId?: string, file = false) =>
    api.get<{ form: string; fields: GovernmentField[]; data: GovernmentStudent[] }>('/government/students', { sectionId, file: file ? '1' : undefined }),
  cbse: (sectionId: string) => api.get<{ columns: string[]; rows: string[][] }>('/government/cbse', { sectionId, file: '1' }),
  yearEnd: (sessionId: string) => api.get<{ session: string; columns: string[]; rows: string[][]; waiting: number }>('/government/year-end', { sessionId }),
  save: (rows: Record<string, unknown>[], how: { dryRun: boolean; blank: 'keep' | 'clear' }) => api.put<GovernmentSaved>('/government/students', { rows, ...how }),
}

export const history = {
  list: (filters: HistoryFilters, before?: string) => api.get<HistoryPage>('/history', { ...filters, before }),
  save: (save: { at: string; byId: string | null }, filters: HistoryFilters) =>
    api.get<{ total: number; data: HistoryRecord[] }>('/history/save', { ...filters, at: save.at, by: save.byId ?? undefined }),
}

export const dashboard = {
  summary: () => api.get<DashboardSummary>('/dashboard/summary'),
}

export const school = {
  sessions: () => api.get<{ data: AcademicSession[] }>('/school/sessions'),
  createSession: (input: { name: string; startDate: string; endDate: string; makeCurrent?: boolean; copySections?: boolean }) =>
    api.post<{ id: string }>('/school/sessions', input),
  switchSession: (id: string) => api.post<{ id: string }>(`/school/sessions/${id}/current`),

  profile: () => api.get<SchoolProfile>('/school/profile'),
  updateProfile: (input: Record<'phone' | 'address' | 'board' | 'affiliationNo' | 'udiseCode', string>) => api.patch<SchoolProfile>('/school/profile', input),
  grades: () => api.get<{ data: { grade: string; from: number }[] }>('/school/grades'),
  saveGrades: (grades: { grade: string; from: number }[]) => api.put<{ data: { grade: string; from: number }[] }>('/school/grades', { grades }),

  classes: () => api.get<{ data: ClassLevel[] }>('/school/classes'),
  createClass: (input: { name: string; code?: string; sortOrder?: number }) =>
    api.post<{ id: string }>('/school/classes', input),
  deleteClass: (id: string) => api.delete<{ id: string }>(`/school/classes/${id}`),

  sections: (query: { classId?: string; sessionId?: string } = {}) => api.get<{ data: Section[] }>('/school/sections', query),
  createSection: (input: { name: string; classId: string; capacity?: number }) =>
    api.post<{ id: string }>('/school/sections', input),
  updateSection: (id: string, input: { classTeacherId?: string | null; capacity?: number | null }) =>
    api.patch<{ id: string }>(`/school/sections/${id}`, input),

  subjects: () => api.get<{ data: Subject[] }>('/school/subjects'),
  createSubject: (input: { name: string; code?: string; kind?: string }) =>
    api.post<{ id: string }>('/school/subjects', input),

  periods: () => api.get<{ data: Period[] }>('/school/periods'),
  createPeriod: (input: { name: string; startTime: string; endTime: string }) =>
    api.post<{ id: string }>('/school/periods', input),
  deletePeriod: (id: string) => api.delete<{ id: string }>(`/school/periods/${id}`),
}

export const timetable = {
  forSection: (sectionId: string) => api.get<{ data: TimetableEntry[] }>('/timetable', { sectionId }),
  mine: () => api.get<MyTimetable>('/timetable/mine'),
  set: (input: { sectionId: string; weekday: number; periodId: string; subjectId: string; staffId: string | null }) =>
    api.put<{ id: string }>('/timetable', input),
  clear: (id: string) => api.delete<{ id: string }>(`/timetable/${id}`),
  cover: (date?: string) => api.get<CoverDay>('/cover', { date }),
  coverOpen: () => api.get<{ data: OpenCover[] }>('/cover/open'),
  setCover: (input: { entryId: string; date: string; staffId: string | null }) => api.put<{ ok: true }>('/cover', input),
}

export const leave = {
  mine: () => api.get<{ canAsk: boolean; today: string; data: Leave[] }>('/leave/mine'),
  ask: (input: { fromDate: string; toDate: string; reason: string }) => api.post<{ id: string }>('/leave', input),
  cancel: (id: string) => api.post<{ id: string }>(`/leave/${id}/cancel`),
  all: () => api.get<{ today: string; data: StaffLeave[] }>('/leave'),
  decide: (id: string, input: { approve: boolean; note?: string }) => api.post<{ id: string; coverFrom?: string | null }>(`/leave/${id}/decide`, input),
}

type PlanText = { topic: string; how: string; send: boolean }

export const lessonPlans = {
  mine: (week?: string) => api.get<MyPlans>('/lesson-plans/mine', { week }),
  create: (input: PlanText & { week: string; subjectId: string; sectionIds: string[] }) => api.post<{ ids: string[] }>('/lesson-plans', input),
  update: (id: string, input: PlanText) => api.patch<{ id: string }>(`/lesson-plans/${id}`, input),
  takeBack: (id: string) => api.post<{ id: string }>(`/lesson-plans/${id}/take-back`),
  remove: (id: string) => api.delete<{ id: string }>(`/lesson-plans/${id}`),
  school: (week?: string) => api.get<SchoolPlans>('/lesson-plans', { week }),
  review: (id: string, input: { approve: boolean; version: number; note?: string }) => api.post<{ id: string }>(`/lesson-plans/${id}/review`, input),
}

export type HomeworkInput = { sectionId: string; subjectId: string; title: string; body: string; dueDate: string }

export const homework = {
  options: () => api.get<{ data: HomeworkOption[] }>('/homework/options'),
  list: (sectionId?: string) => api.get<{ today: string; data: Homework[] }>('/homework', { sectionId }),
  create: (input: HomeworkInput) => api.post<{ id: string }>('/homework', input),
  update: (id: string, input: Partial<Omit<HomeworkInput, 'sectionId' | 'subjectId'>>) =>
    api.patch<{ id: string }>(`/homework/${id}`, input),
  remove: (id: string) => api.delete<{ id: string }>(`/homework/${id}`),
  attach: (id: string, file: File) =>
    api.post<Attachment>(`/homework/${id}/files?name=${encodeURIComponent(file.name.slice(-120))}`, file),
  detach: (fileId: string) => api.delete<{ id: string }>(`/files/${fileId}`),
}

/** A parent's own children. The API answers 404 for anyone else's. */
export const family = {
  children: () => api.get<{ school: string; officePhone: string | null; children: Child[] }>('/parent/children'),
  today: (id: string) => api.get<ChildToday>(`/parent/children/${id}/today`),
  homework: (id: string) => api.get<{ today: string; data: ChildHomework[] }>(`/parent/children/${id}/homework`),
  markSeen: (id: string, homeworkId: string) => api.post<{ seen: true }>(`/parent/children/${id}/homework/${homeworkId}/seen`),
  timetable: (id: string) => api.get<{ today: string; data: TimetableEntry[] }>(`/parent/children/${id}/timetable`),
  results: (id: string) => api.get<{ data: ChildResult[] }>(`/parent/children/${id}/results`),
  reportCard: (id: string, examId: string) => api.get<ExamCards>(`/parent/children/${id}/report-card/${examId}`),
  fees: (id: string) => api.get<ChildFees>(`/parent/children/${id}/fees`),
  receipt: (id: string, paymentId: string) => api.get<ReceiptPaper>(`/parent/children/${id}/receipt/${paymentId}`),
  pay: (id: string, invoiceIds: string[]) => api.post<PaymentOrder>(`/parent/children/${id}/pay`, { invoiceIds }),
  confirmPayment: (paymentId: string, input: { paymentId: string; signature: string }) =>
    api.post<PaymentState>(`/parent/payments/${paymentId}/confirm`, input),
  payment: (paymentId: string) => api.get<PaymentState>(`/parent/payments/${paymentId}`),
}

export const enrolment = {
  forStudent: (studentId: string) => api.get<{ data: Enrolment[] }>(`/students/${studentId}/enrolment`),
  enrol: (studentId: string, input: { sectionId: string; rollNo?: string }) =>
    api.post<{ enrolmentId: string; moved: boolean }>(`/students/${studentId}/enrolment`, input),
}

export type RegisterEntry = {
  enrolmentId: string
  status: string
  remarks?: string
  reason?: string
}

export const attendance = {
  register: (query: { sectionId: string; date: string; periodId?: string }) =>
    api.get<Register>('/attendance/register', query),
  save: (input: { sectionId: string; date: string; periodId?: string; entries: RegisterEntry[] }) =>
    api.post<{ saved: number; created: number; updated: number; corrected: number }>(
      '/attendance/register',
      input,
    ),
  report: (query: { sectionId: string; from: string; to: string }) =>
    api.get<AttendanceReport>('/attendance/report', query),
  holidays: () => api.get<{ data: Holiday[] }>('/attendance/holidays'),
  createHoliday: (input: { date: string; name: string; appliesTo?: string }) =>
    api.post<{ id: string }>('/attendance/holidays', input),
}

// ---------------------------------------------------------------- staff

export type StaffEntry = { staffId: string; status: StaffStatus | null; checkIn: string | null; checkOut: string | null; note: string | null }

export const staffAttendance = {
  day: (date?: string) => api.get<StaffDay>('/staff-attendance', { date }),
  save: (input: { date: string; entries: StaffEntry[] }) => api.put<{ saved: number; coverPeriods: number }>('/staff-attendance', input),
  month: (month?: string) => api.get<StaffMonth>('/staff-attendance/month', { month }),
  mine: (month?: string) => api.get<MyStaffMonth>('/staff-attendance/mine', { month }),
}

export const staff = {
  list: (query: { q?: string; status?: string; page?: number } = {}) => api.get<Paginated<StaffSummary>>('/staff', query),
  teachers: () => api.get<Paginated<StaffSummary>>('/staff', { teachingOnly: 'true', pageSize: 100 }),
  get: (id: string) => api.get<StaffDetail>(`/staff/${id}`),
  create: (input: Record<string, unknown>) => api.post<{ id: string }>('/staff', input),
  update: (id: string, input: Record<string, unknown>) => api.patch<{ id: string }>(`/staff/${id}`, input),
  markLeft: (id: string) => api.delete<{ id: string }>(`/staff/${id}`),
  createAccount: (id: string, input: { phone: string; email?: string; role: string }) =>
    api.post<{ userId: string; phone: string | null; email: string | null; temporaryPassword: string | null }>(`/staff/${id}/account`, input),
  assign: (id: string, input: { sectionId: string; subjectId: string }) =>
    api.post<{ id: string }>(`/staff/${id}/assignments`, input),
  unassign: (assignmentId: string) => api.delete<{ id: string }>(`/staff/assignments/${assignmentId}`),
}

// -------------------------------------------------------------- notices

export type NoticeAudience = {
  type: 'everyone' | 'role' | 'class_level' | 'section' | 'student'
  roleKey?: string
  classLevelId?: string
  sectionId?: string
  studentId?: string
}

export type NoticeSummary = {
  /** Their own notice, or the office's to manage. */
  canEdit: boolean
  id: string
  title: string
  category: string | null
  priority: 'low' | 'normal' | 'high' | 'urgent'
  status: 'draft' | 'published' | 'archived'
  publishAt: string
  expiresAt: string | null
  excerpt: string
  truncated: boolean
  createdBy: string | null
  read: boolean
}

export const notices = {
  list: (query: { status?: string; unreadOnly?: boolean; page?: number; pageSize?: number } = {}) =>
    api.get<Paginated<NoticeSummary> & { alertLog?: boolean }>('/notices', query as Record<string, string | number | undefined>),
  get: (id: string) => api.get<Record<string, unknown>>(`/notices/${id}`),
  create: (input: Record<string, unknown>) => api.post<{ id: string }>('/notices', input),
  publish: (id: string) => api.post<{ id: string; status: string }>(`/notices/${id}/publish`),
  archive: (id: string) => api.delete<{ id: string }>(`/notices/${id}`),
}

// --------------------------------------------------------------- alerts

export const alerts = {
  log: (query: { date?: string; kind?: string; noticeId?: string }) => api.get<AlertLog>('/alerts/log', query),
  settings: () => api.get<AlertSettings>('/alerts/settings'),
  saveSettings: (input: Record<string, unknown>) => api.put<{ ok: true }>('/alerts/settings', input),
}

// ---------------------------------------------------------------- exams

export const exams = {
  list: () => api.get<{ data: ExamRow[] }>('/exams'),
  get: (id: string) => api.get<Record<string, unknown>>(`/exams/${id}`),
  create: (input: { name: string; classLevelId: string }) => api.post<{ id: string }>('/exams', input),
  remove: (id: string) => api.delete<{ id: string; deleted: boolean }>(`/exams/${id}`),
  addPaper: (examId: string, input: Record<string, unknown>) =>
    api.post<{ id: string }>(`/exams/${examId}/subjects`, input),
  setStatus: (examId: string, status: string) =>
    api.post<{ id: string; status: string }>(`/exams/${examId}/status`, { status }),
  marks: (examSubjectId: string, sectionId: string) =>
    api.get<Record<string, unknown>>(`/exams/subjects/${examSubjectId}/marks`, { sectionId }),
  saveMarks: (examSubjectId: string, input: Record<string, unknown>) =>
    api.post<{ saved: number }>(`/exams/subjects/${examSubjectId}/marks`, input),
  results: (examId: string) => api.get<{ data: Record<string, unknown>[] }>(`/exams/${examId}/results`),
  cards: (examId: string, kind: 'report' | 'admit') => api.get<ExamCards>(`/exams/${examId}/cards`, { kind }),
}

// ----------------------------------------------------------------- fees

export const reports = {
  trends: (sessionId?: string) => api.get<Trends>('/reports/trends', { sessionId }),
}

export const fees = {
  heads: () => api.get<{ data: FeeHead[] }>('/fees/heads'),
  createHead: (input: { name: string }) => api.post<{ id: string }>('/fees/heads', input),
  structures: () => api.get<{ data: FeePlan[] }>('/fees/structures'),
  createStructure: (input: Record<string, unknown>) => api.post<{ id: string }>('/fees/structures', input),
  changeStructure: (id: string, input: Record<string, unknown>, preview: boolean) =>
    api.put<BillEffect>(`/fees/structures/${id}?preview=${preview}`, input),
  removeStructure: (id: string) => api.delete<{ ok: true }>(`/fees/structures/${id}`),
  takeBack: (id: string, input: { sectionId?: string; studentId?: string; reason?: string }, preview: boolean) =>
    api.post<TakenBack>(`/fees/structures/${id}/take-back?preview=${preview}`, input),
  importPlans: (rows: Record<string, unknown>[], dryRun: boolean) => api.post<PlansResult>('/fees/structures/import', { rows, dryRun }),
  importOldDues: (rows: Record<string, unknown>[], dryRun: boolean) => api.post<OldDuesResult>('/fees/old-dues/import', { rows, dryRun }),
  oldDues: () => api.get<{ data: OldDuesFile[] }>('/fees/old-dues'),
  takeBackOldDues: (input: { at?: string; invoiceId?: string; reason?: string }, preview: boolean) =>
    api.post<TakenBack>(`/fees/old-dues/take-back?preview=${preview}`, input),
  concessions: () => api.get<{ data: Concession[] }>('/fees/concessions'),
  addConcession: (input: ConcessionInput) => api.post<{ id: string }>('/fees/concessions', input),
  saveConcession: (id: string, input: ConcessionInput) => api.put<{ ok: true }>(`/fees/concessions/${id}`, input),
  concessionsGiven: () => api.get<{ data: ConcessionGiven[] }>('/fees/concessions/given'),
  giveConcession: (studentId: string, input: { concessionId: string; feeHeadId?: string; reason?: string }, preview: boolean) =>
    api.post<BillEffect>(`/fees/student/${studentId}/concessions?preview=${preview}`, input),
  removeConcession: (studentId: string, id: string, preview: boolean) =>
    api.post<BillEffect>(`/fees/student/${studentId}/concessions/${id}/remove?preview=${preview}`),
  assign: (input: { sectionId: string; feeStructureId: string }) =>
    api.post<{ created: number; skipped: number }>('/fees/assign', input),
  forStudent: (studentId: string) => api.get<StudentFees>(`/fees/student/${studentId}`),
  fineRule: () => api.get<{ rule: FineRule | null }>('/fees/fine-rule'),
  saveFineRule: (input: Record<string, unknown>) => api.put<{ bills: number }>('/fees/fine-rule', input),
  waiveFine: (invoiceId: string, input: { amount: string; reason: string; stopFine: boolean }) =>
    api.post<{ waived: string }>(`/fees/invoices/${invoiceId}/waive-fine`, input),
  setReminders: (studentId: string, on: boolean) => api.put<{ on: boolean }>(`/fees/student/${studentId}/reminders`, { on }),
  collect: (input: Record<string, unknown>) =>
    api.post<{ paymentId: string; receiptNo: string }>('/fees/collect', input),
  reverse: (paymentId: string, reason: string) =>
    api.post<{ reversalReceiptNo: string }>(`/fees/payments/${paymentId}/reverse`, { reason }),
  receipt: (paymentId: string) => api.get<ReceiptPaper>(`/fees/payments/${paymentId}/receipt`),
  daybook: (date?: string) => api.get<Daybook>('/fees/daybook', { date }),
  outstanding: () => api.get<{ data: FeeDue[] }>('/fees/outstanding'),
  remindPreview: (studentIds: string[]) => api.post<ReminderPreview>('/fees/remind/preview', { studentIds }),
  remind: (studentIds: string[]) => api.post<{ students: number; alerted: number }>('/fees/remind', { studentIds }),
  online: () => api.get<{ data: OnlineFee[] }>('/fees/online'),
  checkOnline: (id: string) => api.post<{ status: string }>(`/fees/online/${id}/check`),
  onlineSettings: () => api.get<OnlineFeeSettings>('/fees/online/settings'),
  saveOnlineSettings: (input: { enabled: boolean; linkedAccountId: string | null; convenienceFee: string }) =>
    api.put<{ ok: true }>('/fees/online/settings', input),
}

// ------------------------------------------------------------ onboarding

export const onboarding = {
  importStudents: (rows: Record<string, unknown>[], dryRun: boolean) => api.post<ImportResult>('/students/import', { rows, dryRun }),

  guardians: (studentId: string) => api.get<{ data: Guardian[] }>(`/students/${studentId}/guardians`),
  addGuardian: (studentId: string, input: Record<string, unknown>) =>
    api.post<{ guardianId: string; reusedExisting: boolean }>(`/students/${studentId}/guardians`, input),
  removeGuardian: (studentId: string, guardianId: string) =>
    api.delete<{ removed: true }>(`/students/${studentId}/guardians/${guardianId}`),

  setWhatsapp: (studentId: string, guardianId: string, on: boolean) =>
    api.put<{ on: boolean }>(`/students/${studentId}/guardians/${guardianId}/whatsapp`, { on }),

  promotePreview: (input: { fromSectionId: string; toSectionId: string }) =>
    api.post<PromotionPlan>('/enrolment/promote/preview', input),
  promote: (input: { fromSectionId: string; toSectionId: string; retainStudentIds?: string[] }) =>
    api.post<{ promoted: number; retained: number }>('/enrolment/promote', input),
}
