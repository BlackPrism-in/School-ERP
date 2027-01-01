import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { normalizeIndianMobile } from '../../lib/phone.js'
import { badRequest } from '../../lib/errors.js'
import type { Tx } from '../../db/client.js'
import { schoolDate } from '../../lib/school-day.js'
import { findSection, latinDigits, readBirthDate, readGender, readRelation, type Section } from './import-values.js'

/**
 * Bulk student import.
 *
 * Schools onboard from a spreadsheet, always — and their spreadsheet is never
 * clean. The design rule here is that **nothing is written until the whole
 * file is valid**: a partial import leaves an office unable to tell which of
 * 400 rows landed, and re-running it duplicates whatever did.
 *
 * So there are two calls with identical validation:
 *   dryRun: true  → report every problem, write nothing
 *   dryRun: false → write all rows in one transaction, or none
 *
 * A problem stops the import. A warning is something the office should know
 * about before it goes ahead.
 */

const text = (max: number) => z.string().trim().max(max, `This is longer than ${max} letters.`)
const optional = (max: number) => text(max).transform((v) => v || undefined).optional()

const rowSchema = z.object({
  admissionNo: z.string({ error: 'The admission number is missing.' }).trim().min(1, 'The admission number is missing.').max(40, 'This is longer than 40 letters.'),
  firstName: z.string({ error: 'The name is missing.' }).trim().min(1, 'The name is missing.').max(80, 'This is longer than 80 letters.'),
  lastName: optional(80),
  dateOfBirth: optional(40),
  gender: optional(40),
  className: optional(60),
  sectionName: optional(30),
  rollNo: optional(20),
  guardianName: optional(80),
  // Stored as +91XXXXXXXXXX: it is the parent's WhatsApp sign-in.
  guardianPhone: optional(40).transform((v, ctx) => {
    if (!v) return undefined
    const n = normalizeIndianMobile(latinDigits(v))
    if (!n) ctx.addIssue({ code: 'custom', message: `“${v}” is not a 10-digit mobile number.` })
    return n ?? undefined
  }),
  guardianRelation: optional(40),
})

type Row = z.infer<typeof rowSchema> & { line: number; dob: string | null; sex: string | null; section?: Section }
type Problem = { row: number; field: string; message: string }

const MAX_PROBLEMS = 1000

export async function studentImportRoutes(app: FastifyInstance) {
  app.post('/students/import', { bodyLimit: 4 * 1024 * 1024 }, async (request) => {
    const principal = request.require('student.import')
    const body = z
      .object({
        dryRun: z.boolean().default(true),
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(2000, 'A file can have up to 2,000 students. Split it in two.'),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const [now] = await tx<{ today: string; session_id: string | null }[]>`
        select ${schoolDate(tx)}::text as today, (select id from academic_session where is_current limit 1) as session_id
      `
      if (!now!.session_id) throw badRequest('No current academic session.')

      const problems: Problem[] = []
      const warnings: { row: number; message: string }[] = []
      const rows: Row[] = []

      // ------------------------------------------------------ each row alone
      body.rows.forEach((raw, index) => {
        // Where it is in their file, which may have a title or gaps in it.
        const line = Number.isInteger(raw._line) ? (raw._line as number) : index + 2
        const result = rowSchema.safeParse(raw)
        if (!result.success) {
          for (const issue of result.error.issues) {
            problems.push({ row: line, field: String(issue.path[0] ?? '?'), message: issue.message })
          }
          return
        }
        const row = result.data
        const dob = row.dateOfBirth ? readBirthDate(row.dateOfBirth, now!.today) : null
        if (dob && 'problem' in dob) problems.push({ row: line, field: 'dateOfBirth', message: dob.problem })
        const sex = row.gender ? readGender(row.gender) : null
        if (row.gender && !sex) problems.push({ row: line, field: 'gender', message: `Can’t read “${row.gender}”. Use boy, girl or other.` })
        if (row.sectionName && !row.className) problems.push({ row: line, field: 'className', message: 'A section needs its class.' })
        if (row.guardianName && !row.guardianPhone) {
          warnings.push({ row: line, message: `${row.guardianName} has no mobile number, so no parent is added for ${row.firstName}.` })
        }
        rows.push({ ...row, line, dob: dob && 'date' in dob ? dob.date : null, sex: sex ?? null })
      })

      // ------------------------------------------- against each other, and the school
      await checkAdmissionNumbers(tx, rows, problems)
      await placeInClasses(tx, rows, problems, now!.session_id)
      const parents = await matchParents(tx, rows, warnings)

      const wrong = new Set(problems.map((p) => p.row)).size
      const summary = { totalRows: body.rows.length, validRows: body.rows.length - wrong, problemRows: wrong }
      problems.sort((a, b) => a.row - b.row)
      warnings.sort((a, b) => a.row - b.row)
      const answer = {
        dryRun: body.dryRun,
        imported: 0,
        summary,
        // A 2,000-row file with one wrong column would be a wall of the same error.
        problems: problems.slice(0, MAX_PROBLEMS),
        truncatedProblems: Math.max(0, problems.length - MAX_PROBLEMS),
        warnings: warnings.slice(0, MAX_PROBLEMS),
      }
      if (problems.length || body.dryRun) return answer

      // ------------------------------------------------------------ write
      // One statement for each table: the database is a country away from the
      // server, and a trip for every student would outlast the request.
      const students = rows.map((r) => ({ ...r, id: randomUUID() }))
      await tx`
        insert into student (id, tenant_id, admission_no, first_name, last_name, date_of_birth, gender, admission_date)
        select s.id, app_current_tenant(), s.admission_no, s.first_name, s.last_name, s.dob, s.gender, ${now!.today}::date
          from jsonb_to_recordset(${tx.json(students.map((s) => ({ id: s.id, admission_no: s.admissionNo, first_name: s.firstName, last_name: s.lastName ?? null, dob: s.dob, gender: s.sex })))}::jsonb)
            as s(id uuid, admission_no text, first_name text, last_name text, dob date, gender text)
      `
      const placed = students.filter((s) => s.section)
      if (placed.length) {
        await tx`
          insert into enrolment (tenant_id, student_id, session_id, branch_id, class_level_id, section_id, roll_no)
          select app_current_tenant(), e.student_id, ${now!.session_id}, e.branch_id, e.class_level_id, e.section_id, e.roll_no
            from jsonb_to_recordset(${tx.json(placed.map((s) => ({ student_id: s.id, branch_id: s.section!.branch_id, class_level_id: s.section!.class_level_id, section_id: s.section!.id, roll_no: s.rollNo ?? null })))}::jsonb)
              as e(student_id uuid, branch_id uuid, class_level_id uuid, section_id uuid, roll_no text)
        `
      }
      const added = [...parents.values()].filter((p) => p.isNew)
      if (added.length) {
        await tx`
          insert into guardian (id, tenant_id, first_name, phone)
          select g.id, app_current_tenant(), g.name, g.phone
            from jsonb_to_recordset(${tx.json(added.map(({ id, name, phone }) => ({ id, name, phone })))}::jsonb) as g(id uuid, name text, phone text)
        `
      }
      const linked = students.filter((s) => s.guardianPhone)
      if (linked.length) {
        await tx`
          insert into student_guardian (tenant_id, student_id, guardian_id, relation, is_primary_contact, is_consent_giver)
          select app_current_tenant(), l.student_id, l.guardian_id, l.relation, true, true
            from jsonb_to_recordset(${tx.json(linked.map((s) => ({ student_id: s.id, guardian_id: parents.get(s.guardianPhone!)!.id, relation: readRelation(s.guardianRelation) })))}::jsonb)
              as l(student_id uuid, guardian_id uuid, relation text)
        `
      }

      request.log.info({ imported: students.length, by: principal.user.userId }, 'student import committed')
      return { ...answer, imported: students.length }
    })
  })
}

async function checkAdmissionNumbers(tx: Tx, rows: Row[], problems: Problem[]) {
  if (!rows.length) return
  const key = (v: string) => v.toLowerCase()
  const existing = await tx<{ key: string; removed: boolean }[]>`
    select lower(admission_no) as key, bool_and(deleted_at is not null) as removed
      from student where lower(admission_no) in ${tx([...new Set(rows.map((r) => key(r.admissionNo)))])} group by 1
  `
  const taken = new Map(existing.map((e) => [e.key, e.removed]))
  const seen = new Map<string, number>()
  for (const row of rows) {
    const k = key(row.admissionNo)
    const say = (message: string) => problems.push({ row: row.line, field: 'admissionNo', message })
    // Twice in one file is as damaging as twice in the school, and easier to miss.
    if (seen.has(k)) say(`Duplicate of row ${seen.get(k)} in this file.`)
    else seen.set(k, row.line)
    if (taken.has(k)) say(taken.get(k) ? `${row.admissionNo} belonged to a student who was removed. Use another number.` : `${row.admissionNo} already exists in the school.`)
  }
}

async function placeInClasses(tx: Tx, rows: Row[], problems: Problem[], sessionId: string) {
  const wanted = rows.filter((r) => r.className)
  if (!wanted.length) return
  const sections = await tx<Section[]>`
    select sec.id, sec.class_level_id, sec.branch_id, cl.name as class_name, sec.name as section_name
      from section sec join class_level cl on cl.id = sec.class_level_id
     where sec.session_id = ${sessionId} and sec.deleted_at is null
     order by cl.name, sec.name
  `
  for (const row of wanted) {
    const found = findSection(sections, row.className!, row.sectionName)
    if ('section' in found) row.section = found.section
    else problems.push({ row: row.line, field: found.field, message: found.problem })
  }

  const withRoll = rows.filter((r) => r.section && r.rollNo)
  if (!withRoll.length) return
  const used = await tx<{ section_id: string; roll_no: string }[]>`
    select section_id, roll_no from enrolment
     where session_id = ${sessionId} and roll_no is not null and section_id in ${tx([...new Set(withRoll.map((r) => r.section!.id))])}
  `
  const taken = new Set(used.map((u) => `${u.section_id} ${u.roll_no}`))
  const seen = new Map<string, number>()
  for (const row of withRoll) {
    const k = `${row.section!.id} ${row.rollNo}`
    const where = `${row.section!.class_name} ${row.section!.section_name}`
    if (taken.has(k)) problems.push({ row: row.line, field: 'rollNo', message: `Someone in ${where} already has roll number ${row.rollNo}.` })
    else if (seen.has(k)) problems.push({ row: row.line, field: 'rollNo', message: `Row ${seen.get(k)} has the same roll number in ${where}.` })
    else seen.set(k, row.line)
  }
}

type Parent = { id: string; name: string; phone: string; isNew: boolean }

/**
 * One parent for each mobile number, as when a parent is added by hand:
 * brothers and sisters share theirs. A number that already belongs to someone
 * with another name is pointed out, since that person will see the child.
 */
async function matchParents(tx: Tx, rows: Row[], warnings: { row: number; message: string }[]) {
  const parents = new Map<string, Parent>()
  const withPhone = rows.filter((r) => r.guardianPhone)
  if (!withPhone.length) return parents
  const known = await tx<{ id: string; name: string; phone: string }[]>`
    select distinct on (phone) id, phone, trim(first_name || ' ' || coalesce(last_name, '')) as name
      from guardian where phone in ${tx([...new Set(withPhone.map((r) => r.guardianPhone!))])} and deleted_at is null
     order by phone, created_at
  `
  for (const k of known) parents.set(k.phone, { ...k, isNew: false })

  const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, ' ') === b.toLowerCase().replace(/\s+/g, ' ')
  for (const row of withPhone) {
    const phone = row.guardianPhone!
    const child = [row.firstName, row.lastName].filter(Boolean).join(' ')
    const parent = parents.get(phone)
    if (!parent) {
      if (!row.guardianName) warnings.push({ row: row.line, message: `No name for the parent on ${phone.slice(3)}. They are saved as “Parent of ${child}”.` })
      parents.set(phone, { id: randomUUID(), phone, name: row.guardianName ?? `Parent of ${child}`.slice(0, 80), isNew: true })
    } else if (row.guardianName && !same(row.guardianName, parent.name)) {
      warnings.push({ row: row.line, message: `${phone.slice(3)} is ${parent.name}’s number${parent.isNew ? ' in an earlier row' : ''}, not ${row.guardianName}’s. ${parent.name} will see ${child}. Check the number.` })
    }
  }
  return parents
}
