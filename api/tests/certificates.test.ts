import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { assignTeacher, createGuardian, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
const cookie: Record<string, string> = {}
const child: Record<string, { studentId: string; enrolmentId: string }> = {}

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, who: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie: cookie[who]! }, ...(payload ? { payload } : {}) })

const transfer = (over: object = {}) => ({
  kind: 'transfer', fatherName: 'Bimal Roy', motherName: 'Mita Roy', promotion: 'during',
  appliedOn: schoolDay(), leavingOn: schoolDay(), reason: 'Family is moving', conduct: 'Good', ...over,
})
const issue = (who: string, name: string, body: object) => call('POST', `/students/${child[name]!.studentId}/certificates`, who, body)
const code = (r: { json(): { error: { code: string } } }) => r.json().error.code

// The smallest photo there is: one white dot.
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64')
const upload = (who: string, name: string, body = PHOTO) =>
  app.inject({ method: 'POST', url: `/students/${child[name]!.studentId}/photo`, headers: { cookie: cookie[who]!, 'content-type': 'image/png' }, payload: body })

beforeAll(async () => {
  vi.stubEnv('PUSH_DRIVER', 'capture')
  fixture = await resetSchool()
  const t = fixture.tenantId
  const sql = db()
  for (const [name, section] of [['anil', fixture.sectionA], ['bina', fixture.sectionA], ['chand', fixture.sectionB]] as const) {
    child[name] = await createStudentWithEnrolment({ fixture, admissionNo: `ADM-${name}`, firstName: name, sectionId: section })
  }
  await sql`update student set date_of_birth = '2012-02-29', admission_date = '2020-04-01', blood_group = 'B+', city = 'Siliguri' where first_name <> 'chand'`
  const adminId = await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: t, email: 'bursar@test.school', role: 'accountant' })
  const u = await createUser({ tenantId: t, email: 'teacher@test.school', role: 'teacher' })
  await assignTeacher({ fixture, staffId: await createStaff({ tenantId: t, userId: u, employeeNo: 'E1', name: 'Tara' }), sectionId: fixture.sectionA })
  await createGuardian({ tenantId: t, email: 'mum@test.school', studentIds: [child.anil!.studentId] })
  await createGuardian({ tenantId: t, email: 'other@test.school', studentIds: [child.chand!.studentId] })
  // Anil still owes the school.
  await sql`insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, due_date, gross_amount, status, created_by)
            values (${t}, ${fixture.sessionId}, ${child.anil!.enrolmentId}, 'INV-1', '2026-05-01', 500, 'issued', ${adminId})`

  app = await makeApp()
  for (const who of ['admin', 'bursar', 'teacher', 'mum', 'other']) cookie[who] = await login(app, `${who}@test.school`)
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await app.close()
  await closeDb()
})

describe('who may issue', () => {
  it('is the office and nobody else', async () => {
    for (const who of ['bursar', 'teacher', 'mum']) {
      expect((await issue(who, 'anil', transfer())).statusCode).toBe(403)
      expect((await call('GET', '/certificates', who)).statusCode).toBe(403)
      expect((await call('GET', `/students/${child.anil!.studentId}/certificates/new`, who)).statusCode).toBe(403)
      expect((await call('GET', `/id-cards?sectionId=${fixture.sectionA}`, who)).statusCode).toBe(403)
    }
  })
})

describe('the heading', () => {
  it('keeps the board, affiliation and UDISE code', async () => {
    expect((await call('PATCH', '/school/profile', 'admin', { udiseCode: '123' })).statusCode).toBe(400)
    const saved = await call('PATCH', '/school/profile', 'admin', { board: 'WBBSE', affiliationNo: 'A-77', udiseCode: '19010100101' })
    expect(saved.json()).toMatchObject({ name: 'Test School', board: 'WBBSE', affiliationNo: 'A-77', udiseCode: '19010100101' })
    // An older website sends only these two; the rest stays.
    expect((await call('PATCH', '/school/profile', 'admin', { phone: '', address: 'Hill Cart Road' })).json()).toMatchObject({ address: 'Hill Cart Road', board: 'WBBSE' })
  })
})

describe('bonafide certificate', () => {
  it('starts with what the school knows', async () => {
    const res = (await call('GET', `/students/${child.anil!.studentId}/certificates/new`, 'admin')).json()
    expect(res).toMatchObject({
      student: { name: 'anil', dateOfBirth: '2012-02-29' }, place: { className: 'Grade 10', sectionName: 'A', isCurrent: true },
      motherName: 'Parent', fatherName: '', subjects: ['Mathematics'], lastExam: null, attendance: null, due: '500.00',
    })
  })

  it('is numbered and keeps its words when the record changes', async () => {
    const res = await issue('admin', 'anil', { kind: 'bonafide', motherName: 'Mita Roy', purpose: 'Bank account' })
    expect(res.statusCode).toBe(201)
    expect(res.json().number).toBe('BC/2026-27/00001')
    await call('PATCH', `/students/${child.anil!.studentId}`, 'admin', { lastName: 'Roy' })
    const paper = (await call('GET', `/certificates/${res.json().id}`, 'admin')).json()
    expect(paper).toMatchObject({
      issuedBy: 'admin', issuedOn: schoolDay(), cancelled: false,
      details: { studentName: 'anil', className: 'Grade 10', purpose: 'Bank account', school: { board: 'WBBSE' } },
    })
  })

  it('needs a date of birth and a parent', async () => {
    expect(code(await issue('admin', 'chand', { kind: 'bonafide', motherName: 'M', purpose: 'Passport' }))).toBe('no_date_of_birth')
    expect(code(await issue('admin', 'bina', { kind: 'bonafide', purpose: 'Passport' }))).toBe('no_parent')
  })
})

describe('transfer certificate', () => {
  let id: string

  it('refuses days that cannot be right, and uses up no number', async () => {
    expect(code(await issue('admin', 'anil', transfer({ leavingOn: schoolDay(1) })))).toBe('future_date')
    expect(code(await issue('admin', 'anil', transfer({ leavingOn: '2019-01-01' })))).toBe('before_admission')
    expect((await issue('admin', 'anil', transfer({ reason: ' ' }))).statusCode).toBe(400)
  })

  it('is given even when fees are due, and takes the child off the roll', async () => {
    const res = await issue('admin', 'anil', transfer({ extra: [{ label: 'Games played', value: 'Football' }] }))
    expect(res.statusCode).toBe(201)
    expect(res.json().number).toBe('TC/2026-27/00001')
    id = res.json().id
    const paper = (await call('GET', `/certificates/${id}`, 'admin')).json()
    expect(paper.details).toMatchObject({ studentName: 'anil Roy', extra: [{ label: 'Games played', value: 'Football' }] })
    expect(JSON.stringify(paper)).not.toContain('500')

    expect((await call('GET', `/students/${child.anil!.studentId}`, 'admin')).json().status).toBe('transferred')
    const register = (await call('GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${schoolDay()}`, 'admin')).body
    expect(register).not.toContain(child.anil!.enrolmentId)
    // The family can still see what they owe and what was marked.
    expect((await call('GET', `/students/${child.anil!.studentId}`, 'mum')).statusCode).toBe(200)
  })

  it('is given once, also when pressed twice at the same moment', async () => {
    expect(code(await issue('admin', 'anil', transfer()))).toBe('not_at_school')
    expect(code(await issue('admin', 'anil', { kind: 'bonafide', motherName: 'M', purpose: 'Bank' }))).toBe('not_at_school')
    const twice = await Promise.all([issue('admin', 'bina', transfer()), issue('admin', 'bina', transfer())])
    expect(twice.map((r) => r.statusCode).sort()).toEqual([201, 409])
  })

  it('stops class notices to the family that left', async () => {
    const sent = await call('POST', '/notices', 'admin', { title: 'Picnic', body: 'On Friday', audiences: [{ type: 'class_level', classLevelId: fixture.classId }] })
    await call('POST', `/notices/${sent.json().id}/publish`, 'admin')
    const told = await db()<{ email: string }[]>`select u.email from alert a join app_user u on u.id = a.user_id where a.kind = 'notice' and u.email in ('mum@test.school', 'other@test.school')`
    expect(told.map((r) => r.email)).toEqual(['other@test.school'])
  })

  it('cannot be edited or deleted, even in the database', async () => {
    await expect(db()`update certificate set details = '{}' where id = ${id}`).rejects.toThrow(/cannot be changed/)
    await expect(db()`delete from certificate where id = ${id}`).rejects.toThrow(/cannot be deleted/)
  })

  it('is cancelled with a reason, which puts the child back in class', async () => {
    expect((await call('POST', `/certificates/${id}/cancel`, 'teacher', { reason: 'Wrong child' })).statusCode).toBe(403)
    expect((await call('POST', `/certificates/${id}/cancel`, 'admin', { reason: '' })).statusCode).toBe(400)
    expect((await call('POST', `/certificates/${id}/cancel`, 'admin', { reason: 'They are staying' })).statusCode).toBe(200)
    expect(code(await call('POST', `/certificates/${id}/cancel`, 'admin', { reason: 'Again' }))).toBe('already_cancelled')
    expect((await call('GET', `/students/${child.anil!.studentId}`, 'admin')).json().status).toBe('active')
    expect((await call('GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${schoolDay()}`, 'admin')).body).toContain(child.anil!.enrolmentId)
    // The number is not used again.
    expect((await issue('admin', 'anil', transfer())).json().number).toBe('TC/2026-27/00003')
  })

  it('stays in the register, cancelled ones too', async () => {
    const all = (await call('GET', '/certificates?kind=transfer', 'admin')).json()
    expect(all.total).toBe(3)
    expect(all.data.find((c: { id: string }) => c.id === id)).toMatchObject({ cancelled: true, cancelReason: 'They are staying' })
    expect((await call('GET', '/certificates?q=bina', 'admin')).json().total).toBe(1)
    expect((await call('GET', '/certificates?q=%25', 'admin')).json().total).toBe(0)
    expect((await call('GET', `/students/${child.anil!.studentId}/certificates`, 'admin')).json().data).toHaveLength(3)
  })

  it('leaves a trail of who did what', async () => {
    const rows = await db()`select action from audit_log where entity_type = 'certificate' and entity_id = ${id} order by created_at`
    expect(rows.map((r) => String(r.action).toLowerCase())).toEqual(['insert', 'update'])
  })
})

describe('a child already given a class for next year', () => {
  it('still gets a bonafide for this year, and a transfer takes them out of both', async () => {
    const sql = db()
    const { studentId } = child.bina!
    const held = (await call('GET', `/students/${studentId}/certificates`, 'admin')).json().data
    for (const c of held) if (!c.cancelled) await call('POST', `/certificates/${c.id}/cancel`, 'admin', { reason: 'Came back' })
    const [now] = await sql<{ name: string }[]>`select name from academic_session where is_current`
    const [next] = await sql<{ id: string }[]>`
      insert into academic_session (tenant_id, name, start_date, end_date, is_current)
      select tenant_id, 'Next year', start_date + 365, end_date + 365, false from academic_session where is_current returning id`
    await sql`insert into enrolment (tenant_id, student_id, session_id, branch_id, class_level_id, section_id)
              select tenant_id, student_id, ${next!.id}, branch_id, class_level_id, section_id from enrolment where student_id = ${studentId}`
    const statuses = async () => (await sql`select status from enrolment where student_id = ${studentId}`).map((e) => e.status)

    const bonafide = await issue('admin', 'bina', { kind: 'bonafide', fatherName: 'Bimal', purpose: 'Passport' })
    expect(bonafide.statusCode, bonafide.body).toBe(201)
    expect((await call('GET', `/certificates/${bonafide.json().id}`, 'admin')).json().details.sessionName).toBe(now!.name)

    const left = await issue('admin', 'bina', transfer())
    expect(left.statusCode, left.body).toBe(201)
    expect(await statuses()).toEqual(['transferred', 'transferred'])
    await call('POST', `/certificates/${left.json().id}/cancel`, 'admin', { reason: 'Staying after all' })
    expect(await statuses()).toEqual(['enrolled', 'enrolled'])
  })
})

describe('photos and ID cards', () => {
  it('keeps one photo for each student, for those who may see the child', async () => {
    await db()`update student set status = 'active'`
    await db()`update enrolment set status = 'enrolled'`
    expect((await upload('teacher', 'anil')).statusCode).toBe(403)
    expect((await upload('admin', 'anil', Buffer.from('not a photo'))).statusCode).toBe(400)
    const first = (await upload('admin', 'anil')).json().photoId
    const second = (await upload('admin', 'anil')).json().photoId
    expect((await call('GET', `/files/${first}`, 'admin')).statusCode).toBe(404)
    expect((await call('GET', `/students/${child.anil!.studentId}`, 'admin')).json().photoId).toBe(second)
    for (const [who, status] of [['admin', 200], ['teacher', 200], ['mum', 200], ['other', 403]] as const) {
      expect((await call('GET', `/files/${second}`, who)).statusCode, who).toBe(status)
    }
    const [kept] = await db()<{ n: number }[]>`select count(*)::int as n from document_blob`
    expect(kept!.n).toBe(1)
  })

  it('prints a class or one student', async () => {
    const cards = (await call('GET', `/id-cards?sectionId=${fixture.sectionA}`, 'admin')).json()
    expect(cards.data.map((c: { name: string }) => c.name)).toEqual(['anil Roy', 'bina'])
    expect(cards.data[0]).toMatchObject({ className: 'Grade 10', bloodGroup: 'B+', address: 'Siliguri', parentName: 'Parent', photoId: expect.any(String) })
    expect((await call('GET', `/id-cards?studentId=${child.chand!.studentId}`, 'admin')).json().data).toHaveLength(1)
    expect((await call('GET', '/id-cards', 'admin')).statusCode).toBe(400)
  })

  it('removes a photo for good', async () => {
    expect((await call('DELETE', `/students/${child.anil!.studentId}/photo`, 'admin')).statusCode).toBe(200)
    expect((await call('DELETE', `/students/${child.anil!.studentId}/photo`, 'admin')).statusCode).toBe(404)
    const [kept] = await db()<{ n: number }[]>`select count(*)::int as n from document_blob`
    expect(kept!.n).toBe(0)
  })
})
