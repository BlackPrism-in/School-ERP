import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { currentUser, isParentOnly, refreshSession, restoreSession } from '../session'
import { STAFF_ROLES, TEACHING_ROLES } from '../navigation'
import type { Permission, RoleKey } from '../api/types'

declare module 'vue-router' {
  interface RouteMeta {
    /** Signed-in users only. Default for anything under /app. */
    requiresAuth?: boolean
    /** Server-side permission the route needs; the API enforces it regardless. */
    permission?: Permission
    /** One of these roles; the API enforces its own rules regardless. */
    roles?: readonly RoleKey[]
    /** Reachable while a forced password change is pending. */
    allowDuringPasswordChange?: boolean
    /** Reachable before a required two-factor setup is finished. */
    allowBeforeMfa?: boolean
    title?: string
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'landing',
    component: () => import('../views/LandingView.vue'),
    meta: { title: 'EduNova · School ERP' },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { title: 'Sign in · EduNova' },
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: () => import('../views/LegalView.vue'),
    meta: { allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Privacy policy · EduNova' },
  },
  {
    path: '/terms',
    name: 'terms',
    component: () => import('../views/LegalView.vue'),
    meta: { allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Terms of use · EduNova' },
  },
  {
    path: '/refunds',
    name: 'refunds',
    component: () => import('../views/LegalView.vue'),
    meta: { allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Refunds and cancellations · EduNova' },
  },
  {
    path: '/contact',
    name: 'contact',
    component: () => import('../views/LegalView.vue'),
    meta: { allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Contact · EduNova' },
  },
  {
    // Where the link in the password-reset email lands.
    path: '/reset-password',
    name: 'reset-password',
    component: () => import('../views/ResetPasswordView.vue'),
    meta: { allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Set a new password · EduNova' },
  },
  {
    path: '/change-password',
    name: 'change-password',
    component: () => import('../views/ChangePasswordView.vue'),
    meta: { requiresAuth: true, allowDuringPasswordChange: true, allowBeforeMfa: true, title: 'Set a new password' },
  },
  // Pages made to be printed, so without the menu around them.
  {
    path: '/app/exams/:examId/print/:kind(report|admit)',
    name: 'exam-cards',
    component: () => import('../views/exams/PrintCardsView.vue'),
    meta: { requiresAuth: true, permission: 'exam.read', title: 'Print · EduNova' },
  },
  {
    path: '/app/certificates/:id',
    name: 'certificate',
    component: () => import('../views/certificates/PrintCertificateView.vue'),
    meta: { requiresAuth: true, permission: 'student.write', title: 'Certificate · EduNova' },
  },
  {
    path: '/app/id-cards',
    name: 'id-cards',
    component: () => import('../views/certificates/IdCardsView.vue'),
    meta: { requiresAuth: true, permission: 'student.write', title: 'ID cards · EduNova' },
  },
  {
    path: '/app/fees/receipt/:paymentId',
    name: 'receipt',
    component: () => import('../views/fees/PrintReceiptView.vue'),
    meta: { requiresAuth: true, permission: 'fee.read', title: 'Fee receipt · EduNova' },
  },
  {
    path: '/app/family/:studentId/receipt/:paymentId',
    name: 'family-receipt',
    component: () => import('../views/fees/PrintReceiptView.vue'),
    meta: { requiresAuth: true, title: 'Fee receipt · EduNova' },
  },
  {
    path: '/app/family/:studentId/report-card/:examId',
    name: 'family-report-card',
    component: () => import('../views/exams/PrintCardsView.vue'),
    meta: { requiresAuth: true, title: 'Report card · EduNova' },
  },
  {
    path: '/app',
    component: () => import('../views/AppShell.vue'),
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        name: 'dashboard',
        component: () => import('../views/DashboardView.vue'),
        meta: { title: 'Dashboard · EduNova' },
      },
      {
        path: 'students',
        name: 'students',
        component: () => import('../views/students/StudentListView.vue'),
        meta: { permission: 'student.read', title: 'Students · EduNova' },
      },
      {
        path: 'students/:id',
        name: 'student-detail',
        component: () => import('../views/students/StudentDetailView.vue'),
        meta: { permission: 'student.read', title: 'Student · EduNova' },
      },
      {
        path: 'students/:id/certificates/:kind(transfer|bonafide)',
        name: 'issue-certificate',
        component: () => import('../views/certificates/IssueCertificateView.vue'),
        meta: { permission: 'student.write', title: 'New certificate · EduNova' },
      },
      {
        path: 'certificates',
        name: 'certificates',
        component: () => import('../views/certificates/CertificatesView.vue'),
        meta: { permission: 'student.write', title: 'Certificates and ID cards · EduNova' },
      },
      {
        path: 'government',
        name: 'government',
        component: () => import('../views/government/GovernmentView.vue'),
        meta: { permission: 'student.write', title: 'Government records · EduNova' },
      },
      {
        path: 'government/:sectionId',
        name: 'government-class',
        component: () => import('../views/government/GovernmentClassView.vue'),
        meta: { permission: 'student.write', title: 'Government records · EduNova' },
      },
      {
        path: 'trends',
        name: 'trends',
        component: () => import('../views/reports/TrendsView.vue'),
        meta: { permission: 'fee.read', title: 'Trends · EduNova' },
      },
      {
        path: 'history',
        name: 'history',
        component: () => import('../views/history/HistoryView.vue'),
        meta: { permission: 'audit.read', title: 'Change history · EduNova' },
      },
      {
        path: 'attendance',
        name: 'attendance',
        component: () => import('../views/attendance/AttendanceRegisterView.vue'),
        meta: { permission: 'attendance.read', title: 'Attendance · EduNova' },
      },
      {
        path: 'attendance/report',
        name: 'attendance-report',
        component: () => import('../views/attendance/AttendanceReportView.vue'),
        meta: { permission: 'attendance.read', title: 'Attendance report · EduNova' },
      },
      {
        path: 'setup',
        name: 'setup',
        component: () => import('../views/setup/SchoolSetupView.vue'),
        meta: { permission: 'settings.manage', title: 'School setup · EduNova' },
      },
      {
        path: 'setup/year',
        name: 'school-year',
        component: () => import('../views/setup/SchoolYearView.vue'),
        meta: { permission: 'settings.manage', title: 'School year · EduNova' },
      },
      {
        path: 'students/import',
        name: 'student-import',
        component: () => import('../views/students/StudentImportView.vue'),
        meta: { permission: 'student.import', title: 'Import students · EduNova' },
      },
      {
        path: 'staff',
        name: 'staff',
        component: () => import('../views/staff/StaffListView.vue'),
        meta: { permission: 'staff.read', title: 'Staff · EduNova' },
      },
      {
        path: 'staff/attendance',
        name: 'staff-attendance',
        component: () => import('../views/staff/StaffAttendanceView.vue'),
        meta: { permission: 'staff.write', title: 'Staff attendance · EduNova' },
      },
      {
        path: 'my-attendance',
        name: 'my-attendance',
        component: () => import('../views/staff/MyAttendanceView.vue'),
        meta: { roles: STAFF_ROLES, title: 'My attendance · EduNova' },
      },
      {
        path: 'staff/:id',
        name: 'staff-detail',
        component: () => import('../views/staff/StaffDetailView.vue'),
        meta: { permission: 'staff.read', title: 'Staff member · EduNova' },
      },
      {
        path: 'homework',
        name: 'homework',
        component: () => import('../views/homework/HomeworkView.vue'),
        meta: { permission: 'homework.write', title: 'Homework · EduNova' },
      },
      {
        path: 'lesson-plans',
        name: 'lesson-plans',
        component: () => import('../views/lessons/LessonPlansView.vue'),
        meta: { permission: 'homework.write', title: 'Lesson plans · EduNova' },
      },
      {
        path: 'timetable',
        name: 'timetable',
        component: () => import('../views/timetable/TimetableView.vue'),
        meta: { roles: TEACHING_ROLES, title: 'Timetable · EduNova' },
      },
      {
        path: 'leave',
        name: 'leave',
        component: () => import('../views/LeaveView.vue'),
        meta: { roles: STAFF_ROLES, title: 'Leave · EduNova' },
      },
      {
        path: 'family',
        name: 'family',
        component: () => import('../views/family/FamilyView.vue'),
        meta: { roles: ['guardian'], title: 'My children · EduNova' },
      },
      {
        path: 'notices',
        name: 'notices',
        component: () => import('../views/notices/NoticeListView.vue'),
        meta: { permission: 'notice.read', title: 'Notices · EduNova' },
      },
      {
        path: 'notices/:noticeId/alerts',
        name: 'notice-alerts',
        component: () => import('../views/alerts/AlertLogView.vue'),
        props: true,
        meta: { permission: 'notice.write', title: 'Who got this notice · EduNova' },
      },
      {
        path: 'alerts',
        name: 'alerts',
        component: () => import('../views/alerts/AlertLogView.vue'),
        meta: { permission: 'notice.write', roles: ['superadmin', 'admin'], title: 'Alerts sent · EduNova' },
      },
      {
        path: 'alerts/settings',
        name: 'alert-settings',
        component: () => import('../views/alerts/AlertSettingsView.vue'),
        meta: { permission: 'settings.manage', title: 'Alert settings · EduNova' },
      },
      {
        path: 'exams',
        name: 'exams',
        component: () => import('../views/exams/ExamListView.vue'),
        meta: { permission: 'exam.read', title: 'Exams · EduNova' },
      },
      {
        path: 'exams/:id',
        name: 'exam-detail',
        component: () => import('../views/exams/ExamDetailView.vue'),
        meta: { permission: 'exam.read', title: 'Exam · EduNova' },
      },
      {
        path: 'fees',
        name: 'fees',
        component: () => import('../views/fees/FeeCollectionView.vue'),
        meta: { permission: 'fee.read', title: 'Fees · EduNova' },
      },
      {
        path: 'fees/dues',
        name: 'fee-dues',
        component: () => import('../views/fees/DuesView.vue'),
        meta: { permission: 'fee.read', title: 'Who hasn’t paid · EduNova' },
      },
      {
        path: 'fees/setup',
        name: 'fee-setup',
        component: () => import('../views/fees/FeeSetupView.vue'),
        meta: { permission: 'fee.configure', title: 'Fee setup · EduNova' },
      },
      {
        path: 'fees/import',
        name: 'fee-import',
        component: () => import('../views/fees/FeeImportView.vue'),
        meta: { permission: 'fee.configure', title: 'Import fees · EduNova' },
      },
      {
        path: 'security',
        name: 'security',
        component: () => import('../views/SecurityView.vue'),
        meta: { allowBeforeMfa: true, title: 'Security · EduNova' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

/**
 * One resolution pass per navigation.
 *
 * The session is fetched from the server on first navigation rather than
 * trusted from storage — the old build decided who you were by reading
 * `localStorage.getItem('edunova-session')`, which anyone could edit in
 * DevTools to become superadmin.
 */
let bootstrapped = false

router.beforeEach(async (to) => {
  if (!bootstrapped) {
    // Public pages must open even while the server is down, so they ask once
    // and leave the question open. Pages that need the answer wait for it.
    const mustKnow = Boolean(to.meta.requiresAuth) || to.name === 'login'
    bootstrapped = mustKnow
    await (mustKnow ? restoreSession() : refreshSession()).then(
      () => (bootstrapped = true),
      () => undefined,
    )
  }

  const user = currentUser.value

  if (to.meta.requiresAuth && !user) {
    return { name: 'login', query: to.fullPath === '/app' ? {} : { redirect: to.fullPath } }
  }

  // A pending password change blocks everything except setting it. The API
  // enforces this too; this just avoids showing a screen that would 403.
  if (user?.mustChangePassword && !to.meta.allowDuringPasswordChange) {
    return { name: 'change-password' }
  }

  // Same idea for roles that must use two-factor: the API answers 403 to
  // everything else until it is on.
  if (user?.mfaEnrolmentRequired && !user.mustChangePassword && !to.meta.allowBeforeMfa) {
    return { name: 'security' }
  }

  if (user && !user.mustChangePassword && to.name === 'change-password' && !to.query.voluntary) {
    return { name: 'dashboard' }
  }

  if (user && (to.name === 'login' || to.name === 'landing')) {
    return { name: 'dashboard' }
  }

  // A parent's permissions cover their own child's records, but the office
  // pages are laid out for a whole school. Their own page is /app/family.
  if (isParentOnly.value && (to.name === 'dashboard' || (to.meta.permission && to.name !== 'notices'))) {
    return { name: 'family' }
  }

  if (to.meta.roles && user && !to.meta.roles.some((r) => user.roles.includes(r))) {
    return { name: 'dashboard' }
  }

  if (to.meta.permission && user && !user.permissions.includes(to.meta.permission)) {
    return { name: 'dashboard' }
  }

  return true
})

router.afterEach((to) => {
  const title = to.meta.title
  if (title) document.title = title
})
