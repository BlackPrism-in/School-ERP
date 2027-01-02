import {
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileText,
  Heart,
  History,
  Landmark,
  LayoutDashboard,
  Megaphone,
  NotebookPen,
  Settings,
  TrendingUp,
  Upload,
  UserCheck,
  UserCog,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-vue-next'
import type { Permission, RoleKey } from './api/types'

/**
 * The navigation lists only what works. A module joins this list when its
 * screens and API are finished, so a school never meets a locked door.
 */
export type NavItem = {
  id: string
  label: string
  icon: LucideIcon
  to: string
  /** Server-side permission required; absent means every signed-in user. */
  permission?: Permission
  /** Restricts to specific roles on top of the permission check. */
  roles?: RoleKey[]
  section?: string
}

/** Everyone who works at the school. */
export const STAFF_ROLES: RoleKey[] = ['superadmin', 'admin', 'teacher', 'accountant']

/** The fee counter has no timetable of its own. */
export const TEACHING_ROLES: RoleKey[] = ['superadmin', 'admin', 'teacher']

/**
 * A parent holds read permissions for their own child, and sees them on "My
 * children". These pages are laid out for a whole school.
 */
const NOT_PARENTS: RoleKey[] = [...STAFF_ROLES, 'student']

const items: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    to: '/app',
    section: 'Workspace',
  },
  { id: 'family', label: 'My children', icon: Heart, to: '/app/family', roles: ['guardian'] },
  {
    id: 'students',
    label: 'Students',
    icon: Users,
    to: '/app/students',
    permission: 'student.read',
    roles: NOT_PARENTS,
  },
  { id: 'staff', label: 'Staff', icon: UserCog, to: '/app/staff', permission: 'staff.read' },

  {
    id: 'attendance',
    label: 'Attendance',
    icon: ClipboardCheck,
    to: '/app/attendance',
    permission: 'attendance.read',
    roles: NOT_PARENTS,
    section: 'Daily work',
  },
  { id: 'staff-attendance', label: 'Staff attendance', icon: UserCheck, to: '/app/staff/attendance', permission: 'staff.write' },
  { id: 'homework', label: 'Homework', icon: BookOpen, to: '/app/homework', permission: 'homework.write' },
  { id: 'lesson-plans', label: 'Lesson plans', icon: NotebookPen, to: '/app/lesson-plans', permission: 'homework.write' },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays, to: '/app/timetable', roles: TEACHING_ROLES },
  { id: 'notices', label: 'Notices', icon: Megaphone, to: '/app/notices', permission: 'notice.read' },
  { id: 'alerts', label: 'Alerts sent', icon: BellRing, to: '/app/alerts', permission: 'notice.write', roles: ['superadmin', 'admin'] },
  { id: 'exams', label: 'Exams & Marks', icon: FileText, to: '/app/exams', permission: 'exam.read', roles: NOT_PARENTS },
  { id: 'fees', label: 'Fees', icon: WalletCards, to: '/app/fees', permission: 'fee.read', roles: NOT_PARENTS },
  { id: 'leave', label: 'Leave', icon: CalendarClock, to: '/app/leave', roles: STAFF_ROLES },
  // The office has everyone's, its own included, on the month sheet.
  { id: 'my-attendance', label: 'My attendance', icon: UserCheck, to: '/app/my-attendance', roles: ['teacher', 'accountant'] },

  {
    id: 'attendance-report',
    label: 'Attendance report',
    icon: BarChart3,
    to: '/app/attendance/report',
    permission: 'attendance.read',
    // A class-wide report needs section scope. Students and guardians hold
    // attendance.read for their own record, so without this they were shown a
    // link that always 403s.
    roles: ['superadmin', 'admin', 'teacher'],
    section: 'Admin',
  },
  // The accountant sees the fees half.
  { id: 'trends', label: 'Trends', icon: TrendingUp, to: '/app/trends', permission: 'fee.read', roles: ['superadmin', 'admin', 'accountant'] },
  {
    id: 'student-import',
    label: 'Import students',
    icon: Upload,
    to: '/app/students/import',
    permission: 'student.import',
  },
  { id: 'certificates', label: 'Certificates & ID cards', icon: Award, to: '/app/certificates', permission: 'student.write' },
  { id: 'government', label: 'Government records', icon: Landmark, to: '/app/government', permission: 'student.write' },
  { id: 'history', label: 'Change history', icon: History, to: '/app/history', permission: 'audit.read' },
  { id: 'setup', label: 'School setup', icon: Settings, to: '/app/setup', permission: 'settings.manage' },
]

export function navigationFor(permissions: readonly Permission[], roles: readonly RoleKey[]): NavItem[] {
  // For a parent, their children are the front page.
  const parentOnly = roles.length > 0 && roles.every((r) => r === 'guardian')
  return items.filter((item) => {
    if (parentOnly && item.id === 'dashboard') return false
    if (item.permission && !permissions.includes(item.permission)) return false
    if (item.roles && !item.roles.some((r) => roles.includes(r))) return false
    return true
  })
}
