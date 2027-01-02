import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { writeAudit } from '../../lib/audit.js'
import { notFound } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { schoolProfile } from '../school/routes.js'
import { classNumber } from '../students/import-values.js'
import { cbseChecks, cellsOf, dayFirst, FIELDS, FORM, missingOf, writable, type Column, type Kept, type Person } from './fields.js'
import { loadPeople, loadYearEnd } from './records.js'

/**
 * What the school owes UDISE+, APAAR and CBSE about its students.
 *
 * None of the three has an open file format. UDISE+ is typed into its own
 * pages, and CBSE takes only the sheet a school downloads after signing in. So
 * this finds what is missing beforehand and gives the answers in the form's
 * order with the form's codes. It never talks to a government website.
 */
const pickSection = z.object({ sectionId: z.string().uuid().optional(), file: z.literal('1').optional() })
const MAX_PROBLEMS = 1000

// The database's types for the one statement that saves many students.
const TYPES: Record<Column, string> = {
  gender: 'text', date_of_birth: 'date', mother_name: 'text', father_name: 'text', guardian_name: 'text', address_line: 'text', city: 'text', postal_code: 'text',
  mother_tongue: 'smallint', category: 'text', minority: 'smallint', below_poverty_line: 'boolean', antyodaya: 'boolean', disadvantaged: 'boolean',
  special_needs: 'boolean', impairment: 'smallint', disability_certificate: 'boolean', disability_percent: 'smallint', nationality: 'text', out_of_school: 'smallint',
  blood_group: 'text', admission_date: 'date', medium: 'smallint', stream: 'smallint', before_status: 'smallint', before_class: 'text', before_result: 'smallint',
  before_percent: 'numeric', before_days: 'smallint', rte_admission: 'boolean', pen: 'text', apaar_id: 'text', apaar_consent: 'boolean',
}
const COLUMNS = Object.keys(TYPES) as Column[]

/** The questions as the website needs them. */
const QUESTIONS = FIELDS.map(({ show: _s, read: _r, needed: _n, column, ...f }) => ({ ...f, editable: column !== undefined }))

export async function governmentRoutes(app: FastifyInstance) {
  /** How ready each class is. */
  app.get('/government', async (request) => {
    request.require('student.write')
    return request.tx(async (tx) => {
      const sections = new Map<string, { sectionId: string; className: string; sectionName: string; students: number; ready: number; withoutPen: number; cbse: boolean }>()
      for (const p of await loadPeople(tx)) {
        const s = sections.get(p.sectionId) ?? { sectionId: p.sectionId, className: p.className, sectionName: p.sectionName, students: 0, ready: 0, withoutPen: 0, cbse: (classNumber(p.className) ?? 0) > 8 }
        s.students += 1
        if (!missingOf(p).length) s.ready += 1
        if (!p.pen) s.withoutPen += 1
        sections.set(p.sectionId, s)
      }
      return { form: FORM, fields: QUESTIONS, school: await schoolProfile(tx), data: [...sections.values()] }
    })
  })

  /** One class, or the whole school for its file. */
  app.get('/government/students', async (request) => {
    const principal = request.require('student.write')
    const q = pickSection.parse(request.query)
    return request.tx(async (tx) => {
      const people = await loadPeople(tx, { sectionId: q.sectionId })
      await recordReading(tx, request, principal, people, q)
      return {
        form: FORM,
        fields: QUESTIONS,
        data: people.map((p) => ({
          id: p.id, name: p.name, className: p.className, sectionName: p.sectionName,
          cells: cellsOf(p), missing: missingOf(p),
          // Answered by another record, so not to be typed over here.
          locked: FIELDS.filter((f) => f.column && !writable(f, p)).map((f) => f.key),
        })),
      }
    })
  })

  /** For CBSE's own sheet or page: names as they will be printed on certificates, and what to check first. */
  app.get('/government/cbse', async (request) => {
    const principal = request.require('student.write')
    const q = pickSection.required({ sectionId: true }).parse(request.query)
    return request.tx(async (tx) => {
      const people = await loadPeople(tx, { sectionId: q.sectionId })
      await recordReading(tx, request, principal, people, q)
      const subjects = await tx<{ name: string; code: string | null }[]>`
        select distinct sub.name, sub.code from teaching_assignment ta join subject sub on sub.id = ta.subject_id
         where ta.section_id = ${q.sectionId} order by sub.name
      `
      const names = people.map((p) => p.name.toLowerCase().replace(/\s+/g, ' '))
      const columns = ['Admission number', 'Roll number', 'Name', 'Gender', 'Date of birth', 'Category', 'Mother’s name', 'Father’s name', 'Guardian’s name', 'Special needs', 'Minority group', 'APAAR ID', 'Subjects taught in this class', 'Check first']
      return {
        columns,
        rows: people.map((p, i) => {
          const c = cellsOf(p)
          const word = (v: string | undefined) => (v ?? '').replace(/^\d+-/, '')
          return [
            p.admissionNo, p.rollNo ?? '', p.name.toUpperCase(), word(c.gender), dayFirst(p.date_of_birth), word(c.category),
            c.motherName!.toUpperCase(), c.fatherName!.toUpperCase(), c.guardianName!.toUpperCase(), word(c.specialNeeds), word(c.minority), c.apaarId!,
            subjects.map((s) => (s.code ? `${s.name} (${s.code})` : s.name)).join(', '),
            cbseChecks(p, names.indexOf(names[i]!) !== names.lastIndexOf(names[i]!)).join(' '),
          ]
        }),
      }
    })
  })

  /** Part 4.5 of the form, for the end of a school year. */
  app.get('/government/year-end', async (request) => {
    const principal = request.require('student.write')
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(request.query)
    return request.tx(async (tx) => {
      const [session] = await tx<{ name: string }[]>`select name from academic_session where id = ${sessionId}`
      if (!session) throw notFound('No such school year.')
      const rows = await loadYearEnd(tx, sessionId)
      await writeAudit(tx, { action: 'export', entityType: 'student', actorUserId: principal.user.userId, actorLabel: principal.user.displayName, detail: { what: 'year end', year: session.name, students: rows.length }, ip: request.ip, requestId: request.id })
      return {
        session: session.name,
        columns: ['Admission number', 'Name', 'Class', 'Section', 'Roll number', 'PEN', 'Result (4.5.1 a)', 'Marks % (4.5.1 b)', 'From this exam', 'Days attended (4.5.2)', 'Note'],
        rows: rows.map((r) => [
          r.admissionNo, r.name.toUpperCase(), r.className, r.sectionName, r.rollNo ?? '', r.pen ?? '',
          r.status === 'promoted' ? '1-Passed or promoted' : r.status === 'retained' ? '3-Not promoted' : '',
          r.percent === null ? '' : String(r.percent), r.exam ?? '', r.days === null ? '' : String(r.days),
          r.status === 'enrolled' ? 'Not moved to the next year yet' : r.status === 'transferred' ? 'Left with a transfer certificate' : r.status === 'withdrawn' ? 'Left the school' : '',
        ]),
        waiting: rows.filter((r) => r.status === 'enrolled').length,
      }
    })
  })

  /**
   * Answers for one student from the form, or for many from the sheet. As with
   * the student import, a file is saved whole or not at all.
   */
  app.put('/government/students', { bodyLimit: 8 * 1024 * 1024 }, async (request) => {
    const principal = request.require('student.write')
    const body = z
      .object({
        dryRun: z.boolean().default(true),
        /** An empty cell in a sheet says nothing. An emptied box on the form means "remove it". */
        blank: z.enum(['keep', 'clear']).default('keep'),
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(3000, 'A file can have up to 3,000 students. Save it in two parts.'),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      const problems: { row: number; field: string; message: string }[] = []
      const warnings: { row: number; message: string }[] = []

      const ids = body.rows.map((r) => r._id).filter((v): v is string => z.string().uuid().safeParse(v).success)
      const people = await loadPeople(tx, ids.length === body.rows.length ? { studentIds: ids } : {}, !body.dryRun)
      const byId = new Map(people.map((p) => [p.id, p]))
      const byNumber = new Map(people.map((p) => [p.admissionNo.toLowerCase(), p]))

      const changed = new Map<string, { person: Person; row: number }>()
      const seen = new Map<string, number>()
      let answers = 0

      body.rows.forEach((raw, index) => {
        const row = Number.isInteger(raw._line) ? (raw._line as number) : index + 2
        const text = (key: string) => String(raw[key] ?? '').replace(/\s+/g, ' ').trim()
        const number = text('admissionNo')
        const person = byId.get(String(raw._id)) ?? byNumber.get(number.toLowerCase())
        if (!person) {
          problems.push({ row, field: 'admissionNo', message: number ? `No student in class this year has admission number ${number}.` : 'The admission number is missing.' })
          return
        }
        if (seen.has(person.id)) {
          problems.push({ row, field: 'admissionNo', message: `${person.admissionNo} is also in row ${seen.get(person.id)}.` })
          return
        }
        seen.set(person.id, row)

        const next: Person = { ...person }
        let here = 0
        for (const f of FIELDS) {
          if (!(f.key in raw)) continue
          const typed = text(f.key)
          const now = f.show(person)
          if (typed.toLowerCase() === now.toLowerCase() && (typed === now || !f.column)) continue
          if (!typed && body.blank === 'keep') continue
          if (!writable(f, person)) {
            if (f.key !== 'admissionNo' && typed) warnings.push({ row, message: `${f.label} stays “${now || 'empty'}”. It can’t be changed from this file.` })
            continue
          }
          const answer = typed ? f.read!(typed, today) : { value: null }
          if ('problem' in answer) problems.push({ row, field: f.key, message: answer.problem })
          else if (answer.value !== person[f.column!]) {
            Object.assign(next, { [f.column!]: answer.value })
            here += 1
          }
        }

        // An answer to "if yes, which one?" needs the yes.
        const only = (yes: 'special_needs' | 'below_poverty_line', keys: string[], say: string) => {
          if (next[yes] === true) return
          for (const key of keys) {
            const f = FIELDS.find((x) => x.key === key)!
            if (text(key) && next[f.column!] !== null && next[f.column!] !== person[f.column!]) problems.push({ row, field: key, message: say })
            else if (next[f.column!] !== null) Object.assign(next, { [f.column!]: null })
          }
        }
        only('special_needs', ['impairment', 'disabilityCertificate', 'disabilityPercent'], 'This is filled in, but “Child with special needs” is not Yes.')
        only('below_poverty_line', ['antyodaya'], 'This is filled in, but “Below the poverty line” is not Yes.')
        if (next.disability_certificate !== true) next.disability_percent = null

        if (here) {
          answers += here
          changed.set(person.id, { person: next, row })
        }
      })

      await checkNumbers(tx, changed, problems)
      problems.sort((a, b) => a.row - b.row)
      const wrong = new Set(problems.map((p) => p.row)).size
      const answer = {
        dryRun: body.dryRun, saved: 0, students: changed.size, answers, problemRows: wrong,
        problems: problems.slice(0, MAX_PROBLEMS), truncatedProblems: Math.max(0, problems.length - MAX_PROBLEMS), warnings: warnings.slice(0, MAX_PROBLEMS),
      }
      if (problems.length || body.dryRun || !changed.size) return answer

      const rows = [...changed.values()].map(({ person }) => ({ id: person.id, ...Object.fromEntries(COLUMNS.map((c) => [c, person[c]])) }))
      const list = (make: (c: Column) => string) => tx.unsafe(COLUMNS.map(make).join(', '))
      await tx`
        update student s set ${list((c) => `${c} = r.${c}`)}
          from jsonb_to_recordset(${tx.json(rows as never)}::jsonb) as r(id uuid, ${list((c) => `${c} ${TYPES[c]}`)})
         where s.id = r.id
      `
      request.log.info({ saved: rows.length, by: principal.user.userId }, 'government records saved')
      return { ...answer, saved: rows.length }
    })
  })
}

/** A PEN or an APAAR ID belongs to one child. */
async function checkNumbers(tx: Tx, changed: Map<string, { person: Person; row: number }>, problems: { row: number; field: string; message: string }[]) {
  for (const [column, key, label] of [['pen', 'pen', 'PEN'], ['apaar_id', 'apaarId', 'APAAR ID']] as const) {
    const mine = [...changed.values()].filter(({ person }) => person[column as keyof Kept])
    if (!mine.length) continue
    const others = await tx<{ id: string; number: string; name: string }[]>`
      select id, ${tx(column)} as number, concat_ws(' ', first_name, last_name) as name
        from student where ${tx(column)} in ${tx([...new Set(mine.map(({ person }) => person[column]!))])} and deleted_at is null
    `
    const first = new Map<string, number>()
    for (const { person, row } of mine) {
      const number = person[column]!
      // Someone in the same file may be giving theirs up.
      const other = others.find((o) => o.number === number && o.id !== person.id && !(changed.has(o.id) && changed.get(o.id)!.person[column] !== number))
      if (first.has(number)) problems.push({ row, field: key, message: `Row ${first.get(number)} has the same ${label}.` })
      else if (other && !changed.has(other.id)) problems.push({ row, field: key, message: `${other.name} already has this ${label}.` })
      first.set(number, first.get(number) ?? row)
    }
  }
}

/** DPDP: who looked at children's disabilities, and who took a copy of the whole class. */
async function recordReading(tx: Tx, request: { ip: string; id: string }, principal: { user: { userId: string; displayName: string } }, people: Person[], q: { sectionId?: string | undefined; file?: string | undefined }) {
  const sensitive = people.filter((p) => p.special_needs).length
  if (!q.file && !sensitive) return
  await writeAudit(tx, {
    action: q.file ? 'export' : 'sensitive_read', entityType: 'student', actorUserId: principal.user.userId, actorLabel: principal.user.displayName,
    detail: { what: 'government records', sectionId: q.sectionId ?? null, students: people.length, ...(sensitive ? { fields: ['special_needs', 'impairment'] } : {}) },
    ip: request.ip, requestId: request.id,
  })
}
