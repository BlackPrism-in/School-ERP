import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
const cookie: Record<string, string> = {}
const child: Record<string, { studentId: string; enrolmentId: string }> = {}

const call = (method: 'GET' | 'PUT', url: string, who = 'admin', payload?: object) =>
  app.inject({ method, url, headers: { cookie: cookie[who]! }, ...(payload ? { payload } : {}) })
const save = async (rows: object[], over: object = {}) => (await call('PUT', '/government/students', 'admin', { dryRun: false, rows, ...over })).json()
const one = async (name: string) =>
  (await call('GET', '/government/students')).json().data.find((s: { id: string }) => s.id === child[name]!.studentId) as { cells: Record<string, string>; missing: string[]; locked: string[] }
const audits = async (action: string) => db()`select after_data as detail, actor_label from audit_log where action = ${action} order by id`

/** Everything UDISE+ asks of an ordinary child, as people really type it. */
const full = {
  gender: 'girl', dateOfBirth: '5/3/2011', motherName: 'Mita Roy', fatherName: 'Bimal Roy', address: '12 Hill Cart Road', city: 'Siliguri', pincode: '734 001',
  motherTongue: 'bengali', category: 'obc-a', minority: '7', belowPovertyLine: 'No', disadvantaged: 'n', specialNeeds: '2-No', nationality: 'Yes', outOfSchool: 'No',
  admissionDate: '01/04/2020', medium: '19', beforeStatus: 'Another school', beforeClass: 'Class 9',
}

beforeAll(async () => {
  fixture = await resetSchool()
  const t = fixture.tenantId
  for (const [name, section] of [['anil', fixture.sectionA], ['bina', fixture.sectionA], ['chand', fixture.sectionB]] as const) {
    child[name] = await createStudentWithEnrolment({ fixture, admissionNo: `ADM-${name}`, firstName: name, sectionId: section })
  }
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: t, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: t, email: 'teacher@test.school', role: 'teacher' })
  await createGuardian({ tenantId: t, email: 'mum@test.school', studentIds: [child.anil!.studentId] })
  app = await makeApp()
  for (const who of ['admin', 'bursar', 'teacher', 'mum']) cookie[who] = await login(app, `${who}@test.school`)
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('who may see government records', () => {
  it('is the office and nobody else', async () => {
    for (const who of ['bursar', 'teacher', 'mum']) {
      for (const url of ['/government', '/government/students', `/government/cbse?sectionId=${fixture.sectionA}`, `/government/year-end?sessionId=${fixture.sessionId}`]) {
        expect((await call('GET', url, who)).statusCode, `${who} ${url}`).toBe(403)
      }
      expect((await call('PUT', '/government/students', who, { rows: [{ admissionNo: 'ADM-anil' }] })).statusCode).toBe(403)
    }
  })

  it('never shows them on the ordinary student page', async () => {
    const res = await call('GET', `/students/${child.anil!.studentId}`, 'admin')
    expect(Object.keys(res.json())).not.toContain('special_needs')
    expect(res.body).not.toMatch(/impairment|apaar|poverty/i)
  })
})

describe('the sheet', () => {
  it('says what is missing, and takes the linked parent’s name', async () => {
    const anil = await one('anil')
    expect(anil.cells).toMatchObject({ admissionNo: 'ADM-anil', name: 'ANIL', motherName: 'Parent', fatherName: '', className: 'Grade 10' })
    expect(anil.missing).toEqual(expect.arrayContaining(['gender', 'dateOfBirth', 'fatherName', 'motherTongue', 'medium']))
    // Grade 10: no stream yet, and RTE section 12C ends at Class 8.
    for (const key of ['motherName', 'stream', 'rteAdmission', 'pen', 'impairment']) expect(anil.missing).not.toContain(key)
  })

  it('reads what people type and writes the form’s codes', async () => {
    const check = await save([{ admissionNo: 'adm-ANIL', _line: 4, ...full }], { dryRun: true })
    expect(check).toMatchObject({ saved: 0, students: 1, answers: 19, problems: [] })
    expect((await one('anil')).cells.motherTongue).toBe('')

    expect(await save([{ admissionNo: 'adm-ANIL', _line: 4, ...full }])).toMatchObject({ saved: 1, problems: [] })
    const anil = await one('anil')
    expect(anil.cells).toMatchObject({
      gender: '2-Female', dateOfBirth: '05/03/2011', pincode: '734001', motherTongue: '2-Bengali', category: '4-OBC', minority: '7-Not applicable',
      belowPovertyLine: '2-No', nationality: 'Indian', outOfSchool: '0-No', medium: '19-English', beforeStatus: '2-Another school',
    })
    expect(anil.missing).toEqual([])
    const [row] = await db()`select category from student where id = ${child.anil!.studentId}`
    expect(row!.category).toBe('OBC-A')
  })

  it('sent back untouched, changes nothing', async () => {
    const people = (await call('GET', '/government/students')).json().data as { cells: object }[]
    expect(await save(people.map((p) => p.cells), { dryRun: true })).toMatchObject({ students: 0, answers: 0, problems: [], warnings: [] })
  })

  it('leaves what an empty cell doesn’t mention, and says what it will not change', async () => {
    const res = await save([{ admissionNo: 'ADM-anil', _line: 2, name: 'Anil Kumar', motherTongue: '', medium: 'Hindi' }])
    expect(res).toMatchObject({ saved: 1, answers: 1 })
    expect(res.warnings[0].message).toContain('Name stays “ANIL”')
    expect((await one('anil')).cells).toMatchObject({ motherTongue: '2-Bengali', medium: '4-Hindi', name: 'ANIL' })
  })

  it('saves nothing at all when one row is wrong', async () => {
    const res = await save([
      { admissionNo: 'ADM-bina', _line: 2, medium: 'English' },
      { admissionNo: 'ADM-chand', _line: 3, pen: '123', pincode: '034001', motherTongue: 'Klingon', dateOfBirth: '31/02/2012' },
      { admissionNo: 'ADM-none', _line: 4 },
      { admissionNo: 'ADM-bina', _line: 5 },
      { _line: 6, medium: 'English' },
    ])
    expect(res).toMatchObject({ saved: 0, problemRows: 4 })
    expect(res.problems.map((p: { row: number; field: string }) => `${p.row} ${p.field}`)).toEqual(['3 pen', '3 dateOfBirth', '3 pincode', '3 motherTongue', '4 admissionNo', '5 admissionNo', '6 admissionNo'])
    expect((await one('bina')).cells.medium).toBe('')
  })

  it('gives a PEN to one child only', async () => {
    expect(await save([{ admissionNo: 'ADM-anil', pen: '12345678901' }])).toMatchObject({ saved: 1 })
    const res = await save([{ admissionNo: 'ADM-bina', _line: 2, pen: '12345678901' }])
    expect(res.problems[0].message).toBe('anil already has this PEN.')
    const twice = await save([{ admissionNo: 'ADM-bina', _line: 2, apaarId: '111122223333' }, { admissionNo: 'ADM-chand', _line: 3, apaarId: '1111 2222 3333' }])
    expect(twice.problems).toEqual([{ row: 3, field: 'apaarId', message: 'Row 2 has the same APAAR ID.' }])
  })
})

describe('a child with special needs', () => {
  it('needs the yes before the details', async () => {
    const res = await save([{ admissionNo: 'ADM-bina', _line: 2, impairment: 'Low vision' }])
    expect(res.problems[0]).toMatchObject({ field: 'impairment' })
    expect(await save([{ admissionNo: 'ADM-bina', specialNeeds: 'Yes', impairment: '2', disabilityCertificate: 'yes', disabilityPercent: '45%' }])).toMatchObject({ saved: 1 })
    expect((await one('bina')).cells).toMatchObject({ impairment: '2-Low vision', disabilityPercent: '45' })
  })

  it('is logged each time it is read, and a downloaded copy is logged as one', async () => {
    const before = (await audits('sensitive_read')).length
    await call('GET', `/government/students?sectionId=${fixture.sectionA}`)
    await call('GET', `/government/students?sectionId=${fixture.sectionB}`)
    const read = await audits('sensitive_read')
    expect(read).toHaveLength(before + 1)
    expect(read.at(-1)).toMatchObject({ detail: { fields: ['special_needs', 'impairment'], students: 2 } })
    await call('GET', '/government/students?file=1')
    expect((await audits('export')).at(-1)).toMatchObject({ detail: { what: 'government records', students: 3 } })
  })

  it('drops the details when it turns out to be no', async () => {
    await save([{ admissionNo: 'ADM-bina', specialNeeds: 'No' }])
    expect((await one('bina')).cells).toMatchObject({ specialNeeds: '2-No', impairment: '', disabilityCertificate: '', disabilityPercent: '' })
  })
})

describe('the form for one student', () => {
  it('removes an answer when its box is emptied', async () => {
    const form = { _id: child.anil!.studentId, medium: '', pen: '12345678901' }
    expect(await save([form], { blank: 'clear' })).toMatchObject({ saved: 1, answers: 1 })
    expect((await one('anil')).cells).toMatchObject({ medium: '', pen: '12345678901', motherTongue: '2-Bengali' })
    await save([{ admissionNo: 'ADM-anil', medium: 'English' }])
  })
})

describe('classes', () => {
  it('shows how ready each one is', async () => {
    const res = (await call('GET', '/government')).json()
    expect(res.form).toBe('UDISE+ 2025-26')
    expect(res.data.find((s: { sectionId: string }) => s.sectionId === fixture.sectionA)).toMatchObject({ students: 2, ready: 1, withoutPen: 1, cbse: true })
  })
})

describe('the CBSE list', () => {
  it('writes names in capitals and says what to check first', async () => {
    await db()`update student set first_name = 'Anil', last_name = 'K. Roy' where id = ${child.anil!.studentId}`
    await save([{ admissionNo: 'ADM-anil', fatherName: 'Mr Bimal Roy' }])
    const { columns, rows } = (await call('GET', `/government/cbse?sectionId=${fixture.sectionA}`)).json()
    const anil = Object.fromEntries(columns.map((c: string, i: number) => [c, rows.find((r: string[]) => r[0] === 'ADM-anil')[i]]))
    expect(anil).toMatchObject({ Name: 'ANIL K. ROY', Gender: 'Female', 'Date of birth': '05/03/2011', Category: 'OBC', 'Mother’s name': 'MITA ROY' })
    expect(anil['Check first']).toBe('Name: write short forms in full. Father’s name: leave out titles such as Mr, Smt or Late.')
    expect((await call('GET', '/government/cbse')).statusCode).toBe(400)
  })
})

describe('the end of the year', () => {
  it('gives the result, marks and days, and next year answers for last year', async () => {
    const sql = db()
    const t = fixture.tenantId
    const [user] = await sql`select id from app_user where email = 'admin@test.school'`
    const [cls] = await sql`select class_level_id, branch_id from section where id = ${fixture.sectionA}`
    const [exam] = await sql`insert into exam (tenant_id, session_id, class_level_id, name, status, published_at, created_by)
      values (${t}, ${fixture.sessionId}, ${cls!.class_level_id}, 'Annual', 'published', now(), ${user!.id}) returning id`
    await sql`insert into exam_result (tenant_id, exam_id, enrolment_id, obtained_marks, max_marks, percentage, outcome)
      values (${t}, ${exam!.id}, ${child.anil!.enrolmentId}, 391, 500, 78.2, 'pass'), (${t}, ${exam!.id}, ${child.bina!.enrolmentId}, 0, 500, 0, 'absent')`
    await sql`insert into attendance_record (tenant_id, session_id, enrolment_id, date, status, marked_by)
      select ${t}, ${fixture.sessionId}, ${child.anil!.enrolmentId}, d.date, d.status, ${user!.id}
        from (values ('2026-06-01'::date, 'present'), ('2026-06-02', 'late'), ('2026-06-03', 'half_day'), ('2026-06-04', 'absent')) as d(date, status)`

    const yearEnd = async () => (await call('GET', `/government/year-end?sessionId=${fixture.sessionId}`)).json()
    expect((await yearEnd()).waiting).toBe(3)

    const [year] = await sql`insert into academic_session (tenant_id, name, start_date, end_date, status)
      select ${t}, 'Next', start_date + interval '1 year', end_date + interval '1 year', 'planned' from academic_session where id = ${fixture.sessionId} returning id`
    const [next] = await sql`insert into section (tenant_id, branch_id, class_level_id, session_id, name) values (${t}, ${cls!.branch_id}, ${cls!.class_level_id}, ${year!.id}, 'A') returning id`
    for (const [name, status] of [['anil', 'promoted'], ['bina', 'retained']] as const) {
      await sql`insert into enrolment (tenant_id, student_id, session_id, branch_id, class_level_id, section_id) values (${t}, ${child[name]!.studentId}, ${year!.id}, ${cls!.branch_id}, ${cls!.class_level_id}, ${next!.id})`
      await sql`update enrolment set status = ${status} where id = ${child[name]!.enrolmentId}`
    }
    const { rows, waiting } = await yearEnd()
    expect(waiting).toBe(1)
    expect(rows.find((r: string[]) => r[0] === 'ADM-anil').slice(6)).toEqual(['1-Passed or promoted', '78.2', 'Annual', '2', ''])
    // Absent is not nought.
    expect(rows.find((r: string[]) => r[0] === 'ADM-bina').slice(6)).toEqual(['3-Not promoted', '', '', '', ''])

    await sql`update academic_session set is_current = false where id = ${fixture.sessionId}`
    await sql`update academic_session set is_current = true where id = ${year!.id}`
    const anil = await one('anil')
    expect(anil.cells).toMatchObject({ beforeStatus: '1-This school', beforeClass: 'Grade 10', beforeResult: '1-Passed or promoted', beforePercent: '78.2', beforeDays: '2' })
    expect(anil.locked).toContain('beforeStatus')
    const res = await save([{ admissionNo: 'ADM-anil', beforeDays: '200' }])
    expect(res).toMatchObject({ saved: 0, answers: 0 })
    expect(res.warnings).toHaveLength(1)
  })
})
