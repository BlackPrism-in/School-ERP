import { execFileSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { ADMIN_TOTP_SECRET, RESET_TOKEN } from './helpers'

const DB = process.env.E2E_DB ?? 'edunova_e2e'
const ROOT = resolve(import.meta.dirname, '..')
const MIGRATIONS = join(ROOT, 'supabase/migrations')

/**
 * dropdb/createdb/psql pick up PGHOST, PGUSER and PGPASSWORD from the
 * environment, which is how CI reaches its service container.
 */
function psql(sql: string) {
  // -q suppresses the "INSERT 0 1" command tag, which would otherwise be
  // appended to the returned id.
  return execFileSync('psql', ['-q', '-tA', '-d', DB, '-c', sql], { encoding: 'utf8' }).trim()
}

/**
 * Builds the E2E database from the same migrations production will run, then
 * seeds a school with known accounts. Passwords are fixed here **only**
 * because this database is destroyed on every run — nothing in the shipped
 * application ever has a known credential.
 */
export default async function globalSetup() {
  execFileSync('dropdb', ['--if-exists', DB], { stdio: 'ignore' })
  execFileSync('createdb', [DB], { stdio: 'ignore' })

  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    execFileSync('psql', ['-q', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-f', join(MIGRATIONS, file)], {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' },
    })
  }

  // Argon2id hash of E2eTestPassword99 — precomputed so setup stays synchronous.
  const { hashPassword } = await import('../api/src/auth/password.js')
  const hash = await hashPassword('E2eTestPassword99')

  const tenantId = psql(
    `insert into tenant (slug, name) values ('e2e-school', 'Playwright High School') returning id`,
  )
  psql(`select seed_system_roles('${tenantId}')`)
  // Tests run at any hour of the night.
  psql(`insert into alert_setting (tenant_id, quiet_from, quiet_to) values ('${tenantId}', null, null)`)
  psql(`select set_config('app.tenant_id', '${tenantId}', false)`)

  const sessionId = psql(
    `insert into academic_session (tenant_id, name, start_date, end_date, is_current, status)
     values ('${tenantId}', '2026-27', '2026-04-01', '2027-03-31', true, 'active') returning id`,
  )
  const branchId = psql(
    `insert into branch (tenant_id, code, name, is_primary)
     values ('${tenantId}', 'MAIN', 'Main Campus', true) returning id`,
  )
  const classId = psql(
    `insert into class_level (tenant_id, name, sort_order)
     values ('${tenantId}', 'Class 10', 10) returning id`,
  )
  const sectionId = psql(
    `insert into section (tenant_id, branch_id, class_level_id, session_id, name)
     values ('${tenantId}', '${branchId}', '${classId}', '${sessionId}', 'A') returning id`,
  )
  psql(`insert into subject (tenant_id, name) values ('${tenantId}', 'Mathematics')`)

  function makeUser(email: string, name: string, role: string) {
    const id = psql(
      `insert into app_user (tenant_id, email, password_hash, display_name, must_change_password)
       values ('${tenantId}', '${email}', '${hash}', '${name}', false) returning id`,
    )
    psql(
      `insert into user_role (user_id, role_id)
       select '${id}', id from role where tenant_id = '${tenantId}' and key = '${role}'`,
    )
    return id
  }

  // Two-factor is compulsory for admins, so the main one already has it.
  const adminUser = makeUser('admin@e2e.school', 'Olivia Martin', 'admin')
  psql(`update app_user set mfa_enabled = true, mfa_secret = '${ADMIN_TOTP_SECRET}' where id = '${adminUser}'`)
  makeUser('accountant@e2e.school', 'Bikash Das', 'accountant')
  makeUser('newadmin@e2e.school', 'Nita Rai', 'admin')
  const forgetful = makeUser('forgetful@e2e.school', 'Farah Khan', 'teacher')
  psql(
    `insert into password_reset_token (user_id, token_hash, expires_at)
     values ('${forgetful}', '${createHash('sha256').update(RESET_TOKEN).digest('hex')}', now() + interval '1 hour')`,
  )
  const teacherUser = makeUser('teacher@e2e.school', 'Maya Thomas', 'teacher')

  const staffId = psql(
    `insert into staff (tenant_id, user_id, employee_no, first_name, last_name, is_teaching)
     values ('${tenantId}', '${teacherUser}', 'EMP-001', 'Maya', 'Thomas', true) returning id`,
  )
  psql(
    `insert into teaching_assignment (tenant_id, session_id, staff_id, section_id, subject_id)
     select '${tenantId}', '${sessionId}', '${staffId}', '${sectionId}', id
       from subject where tenant_id = '${tenantId}' limit 1`,
  )

  psql(
    `insert into staff (tenant_id, employee_no, first_name, last_name, is_teaching)
     values ('${tenantId}', 'EMP-002', 'Anil', 'Roy', true)`,
  )

  // One parent with two children here, to exercise the child switcher.
  const parentUser = makeUser('parent@e2e.school', 'Sunita Mehta', 'guardian')
  const guardianId = psql(
    `insert into guardian (tenant_id, user_id, first_name, last_name, phone)
     values ('${tenantId}', '${parentUser}', 'Sunita', 'Mehta', '+919800000101') returning id`,
  )
  psql(`insert into online_payment_setting (tenant_id, enabled, convenience_fee) values ('${tenantId}', true, 20)`)

  for (const [admissionNo, first, last, roll] of [
    ['ADM-001', 'Aarav', 'Mehta', '1'],
    ['ADM-002', 'Diya', 'Kapoor', '2'],
    ['ADM-003', 'Ishaan', 'Verma', '3'],
  ]) {
    const studentId = psql(
      `insert into student (tenant_id, admission_no, first_name, last_name, status)
       values ('${tenantId}', '${admissionNo}', '${first}', '${last}', 'active') returning id`,
    )
    psql(
      `insert into enrolment (tenant_id, student_id, session_id, branch_id, class_level_id, section_id, roll_no)
       values ('${tenantId}', '${studentId}', '${sessionId}', '${branchId}', '${classId}', '${sectionId}', '${roll}')`,
    )
    if (admissionNo !== 'ADM-003') {
      psql(
        `insert into student_guardian (tenant_id, student_id, guardian_id, relation)
         values ('${tenantId}', '${studentId}', '${guardianId}', 'mother')`,
      )
    }
  }

  // A bill five days late, sent a month ago: no page can make one of those today.
  psql(
    `insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, issue_date, due_date, gross_amount, created_by,
                          fine_type, fine_value, fine_max, fine_grace_days)
     select e.tenant_id, e.session_id, e.id, 'INV/OLD', d - 30, d - 5, 900, '${adminUser}', 'per_day', 10, 200, 0
       from enrolment e join student st on st.id = e.student_id and st.admission_no = 'ADM-002',
            (select (now() at time zone 'Asia/Kolkata')::date as d) today`,
  )

  // Ids the specs need, rather than re-querying in each one.
  writeFileSync(
    join(ROOT, 'e2e/.fixture.json'),
    JSON.stringify({ tenantId, sessionId, branchId, classId, sectionId }, null, 2),
  )
}
