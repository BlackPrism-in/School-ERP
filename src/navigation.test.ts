import { describe, expect, it } from 'vitest'
import { navigationFor } from './navigation'
import { router } from './router'
import type { Permission, RoleKey } from './api/types'

/**
 * The navigation is permission-driven, so these assertions double as a
 * readable statement of who sees what. The server re-checks everything — a
 * hidden link is a courtesy, not a control — but a teacher being shown a Fees
 * tab that 403s is still a bug worth catching.
 */

const TEACHER: Permission[] = [
  'student.read', 'attendance.read', 'attendance.mark',
  'exam.read', 'exam.mark', 'notice.read', 'notice.write', 'homework.write', 'report.read',
]
const ACCOUNTANT: Permission[] = [
  'student.read', 'fee.read', 'fee.configure', 'fee.collect', 'fee.concession', 'report.read', 'notice.read',
]
const STUDENT: Permission[] = ['student.read', 'attendance.read', 'fee.read', 'exam.read', 'notice.read']
const ADMIN: Permission[] = [
  'student.read', 'student.write', 'student.delete', 'student.import',
  'staff.read', 'staff.write', 'enrolment.manage',
  'attendance.read', 'attendance.mark', 'attendance.correct',
  'fee.read', 'fee.configure', 'fee.collect', 'fee.concession', 'fee.reverse',
  'exam.read', 'exam.configure', 'exam.mark', 'exam.moderate', 'exam.publish',
  'notice.read', 'notice.write', 'report.read', 'audit.read', 'user.manage', 'settings.manage',
]

function idsFor(permissions: Permission[], roles: RoleKey[] = []) {
  return navigationFor(permissions, roles).map((i) => i.id)
}

describe('navigation by role', () => {
  it('gives a teacher their daily work but not money or setup', () => {
    const ids = idsFor(TEACHER, ['teacher'])

    expect(ids).toContain('attendance')
    expect(ids).toContain('exams')
    expect(ids).toContain('notices')
    expect(ids).toContain('students')

    expect(ids).not.toContain('fees')
    expect(ids).not.toContain('setup')
    expect(ids).not.toContain('staff')
    expect(ids).not.toContain('staff-attendance')
    expect(ids).toContain('my-attendance')
    expect(ids).not.toContain('student-import')
  })

  it('gives an accountant fees but never attendance or exams', () => {
    const ids = idsFor(ACCOUNTANT, ['accountant'])

    expect(ids).toContain('fees')
    expect(ids).toContain('students')

    expect(ids).not.toContain('attendance')
    expect(ids).not.toContain('exams')
    expect(ids).not.toContain('setup')
  })

  it('gives a parent their own children, not pages laid out for a whole school', () => {
    expect(idsFor(STUDENT, ['guardian'])).toEqual(['family', 'notices'])
  })

  it('keeps a teacher’s work pages when their own child is at the school', () => {
    const ids = idsFor(TEACHER, ['teacher', 'guardian'])
    expect(ids).toEqual(expect.arrayContaining(['dashboard', 'family', 'students', 'homework', 'timetable', 'leave']))
  })

  it('gives a student only their own read-only surfaces', () => {
    const ids = idsFor(STUDENT, ['student'])

    expect(ids).toEqual(expect.arrayContaining(['dashboard', 'students', 'attendance', 'exams', 'notices', 'fees']))
    expect(ids).not.toContain('staff')
    expect(ids).not.toContain('setup')
    expect(ids).not.toContain('student-import')
    expect(ids).not.toContain('attendance-report')
  })

  it('gives an admin everything that is built', () => {
    const ids = idsFor(ADMIN, ['admin'])
    for (const id of ['students', 'staff', 'staff-attendance', 'attendance', 'notices', 'exams', 'fees', 'setup', 'student-import']) {
      expect(ids).toContain(id)
    }
  })

  it('shows the dashboard to a user with no permissions at all', () => {
    // Failing closed must not mean a blank shell with no way out.
    expect(idsFor([], [])).toEqual(['dashboard'])
  })
})

describe('every link', () => {
  it('opens a real page', () => {
    const everyone = navigationFor(ADMIN, ['superadmin', 'admin', 'teacher', 'accountant', 'guardian'])
    for (const item of everyone) {
      const page = router.resolve(item.to)
      expect(page.name, item.id).toBeTruthy()
      expect(page.name, item.id).not.toBe('not-found')
    }
  })
})
