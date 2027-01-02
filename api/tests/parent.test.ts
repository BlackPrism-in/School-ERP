import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let parentCookie: string
let teacherCookie: string
let mine: { studentId: string; enrolmentId: string }
let sibling: { studentId: string; enrolmentId: string }
let other: { studentId: string; enrolmentId: string }

async function guardianFor(userId: string | null, studentIds: string[], name: string) {
  const [g] = await db()<{ id: string }[]>`
    insert into guardian (tenant_id, first_name, phone, user_id)
    values (${fixture.tenantId}, ${name}, '+919811111111', ${userId}) returning id
  `
  for (const sid of studentIds) {
    await db()`
      insert into student_guardian (student_id, guardian_id, tenant_id, relation)
      values (${sid}, ${g!.id}, ${fixture.tenantId}, 'mother')
    `
  }
}

beforeAll(async () => {
  fixture = await resetSchool()
  const adminId = await createUser({ tenantId: fixture.tenantId, email: 'p-admin@test.school', role: 'admin' })
  const parentId = await createUser({ tenantId: fixture.tenantId, email: 'parent@test.school', role: 'guardian' })
  await createUser({ tenantId: fixture.tenantId, email: 'p-teacher@test.school', role: 'teacher' })

  mine = await createStudentWithEnrolment({ fixture, admissionNo: 'P-1', firstName: 'Aarav', sectionId: fixture.sectionA })
  sibling = await createStudentWithEnrolment({ fixture, admissionNo: 'P-2', firstName: 'Diya', sectionId: fixture.sectionA })
  other = await createStudentWithEnrolment({ fixture, admissionNo: 'P-3', firstName: 'Kabir', sectionId: fixture.sectionA })
  await guardianFor(parentId, [mine.studentId, sibling.studentId], 'Priya')
  await guardianFor(null, [other.studentId], 'Someone Else')

  // Today's attendance, one open invoice and one receipt for Aarav.
  const sql = db()
  await sql`select set_config('app.tenant_id', ${fixture.tenantId}, false)`
  await sql`
    insert into attendance_record (tenant_id, session_id, enrolment_id, date, status, marked_by)
    values (${fixture.tenantId}, ${fixture.sessionId}, ${mine.enrolmentId},
            (now() at time zone 'Asia/Kolkata')::date, 'present', ${adminId})
  `
  await sql`
    insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, due_date, gross_amount, created_by)
    values (${fixture.tenantId}, ${fixture.sessionId}, ${mine.enrolmentId}, 'INV-P-1', current_date + 10, 6500, ${adminId}),
           (${fixture.tenantId}, ${fixture.sessionId}, ${mine.enrolmentId}, 'INV-P-2', current_date + 90, 6500, ${adminId}),
           (${fixture.tenantId}, ${fixture.sessionId}, ${other.enrolmentId}, 'INV-P-3', current_date + 10, 9999, ${adminId}),
           (${fixture.tenantId}, ${fixture.sessionId}, ${sibling.enrolmentId}, 'INV-P-4', current_date - 40, 500, ${adminId})
  `
  // The first bill comes from a fee plan, so it carries the plan's name.
  await sql`
    with plan as (
      insert into fee_structure (tenant_id, session_id, name, status)
      values (${fixture.tenantId}, ${fixture.sessionId}, 'Term 3 fees', 'published') returning id
    ), part as (
      insert into fee_instalment (tenant_id, fee_structure_id, name, due_date, sequence)
      select ${fixture.tenantId}, id, 'Full payment', current_date + 10, 1 from plan returning id
    )
    update invoice set fee_instalment_id = (select id from part) where invoice_no = 'INV-P-1'
  `
  await sql`
    insert into payment (tenant_id, session_id, enrolment_id, receipt_no, amount, method, collected_by)
    values (${fixture.tenantId}, ${fixture.sessionId}, ${mine.enrolmentId}, 'RCT-P-1', 4200, 'cash', ${adminId})
  `

  app = await makeApp()
  parentCookie = await login(app, 'parent@test.school')
  teacherCookie = await login(app, 'p-teacher@test.school')
})

afterAll(async () => {
  await app.close()
  await closeDb()
})

const get = (url: string, cookie = parentCookie) => app.inject({ method: 'GET', url, headers: { cookie } })

describe('parent API', () => {
  it('lists only my own children', async () => {
    const res = await get('/parent/children')
    expect(res.statusCode).toBe(200)
    const names = res.json().children.map((c: { firstName: string }) => c.firstName).sort()
    expect(names).toEqual(['Aarav', 'Diya'])
  })

  it("shows today's attendance, the week and the next fee due", async () => {
    const res = await get(`/parent/children/${mine.studentId}/today`)
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.attendance.status).toBe('present')
    expect(body.week).toHaveLength(1)
    expect(body.nextDue).toMatchObject({ invoiceNo: 'INV-P-1', title: 'Term 3 fees', late: false, balance: 6500 })
    expect(body.totalDue).toBe(13000)
  })

  it('splits fees into pay now, coming up and receipts', async () => {
    const res = await get(`/parent/children/${mine.studentId}/fees`)
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.dueNow.map((d: { invoiceNo: string }) => d.invoiceNo)).toEqual(['INV-P-1'])
    expect(body.upcoming.map((d: { invoiceNo: string }) => d.invoiceNo)).toEqual(['INV-P-2'])
    expect(body.receipts).toEqual([expect.objectContaining({ receiptNo: 'RCT-P-1', amount: 4200, method: 'cash' })])
    expect(body.onlinePayment).toBe(false)
  })

  it('opens the receipts on my own list, and no others', async () => {
    const { id } = (await get(`/parent/children/${mine.studentId}/fees`)).json().receipts[0]
    const res = await get(`/parent/children/${mine.studentId}/receipt/${id}`)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ receiptNo: 'RCT-P-1', amount: '4200.00', student: { name: expect.stringContaining('Aarav'), guardianName: expect.stringContaining('Priya') } })

    // Not through a brother or sister, not through another family, not through the office's address.
    expect((await get(`/parent/children/${sibling.studentId}/receipt/${id}`)).statusCode).toBe(404)
    expect((await get(`/parent/children/${other.studentId}/receipt/${id}`)).statusCode).toBe(404)
    expect((await get(`/parent/children/${mine.studentId}/receipt/${other.studentId}`)).statusCode).toBe(404)
    expect((await get(`/parent/children/${mine.studentId}/receipt/${id}`, teacherCookie)).statusCode).toBeGreaterThanOrEqual(403)

    // Another child's payment cannot be opened through my child either.
    const [theirs] = await db()<{ id: string }[]>`
      insert into payment (tenant_id, session_id, enrolment_id, receipt_no, amount, method, collected_by)
      select tenant_id, session_id, ${other.enrolmentId}, 'RCT-P-9', 100, 'cash', collected_by from payment where id = ${id} returning id
    `
    expect((await get(`/parent/children/${mine.studentId}/receipt/${theirs!.id}`)).statusCode).toBe(404)
    expect((await get(`/parent/children/${other.studentId}/receipt/${theirs!.id}`)).statusCode).toBe(404)
    expect((await get(`/fees/payments/${theirs!.id}/receipt`)).statusCode).toBeGreaterThanOrEqual(403)
  })

  it("answers 404 for another family's child, the same as a missing one", async () => {
    expect((await get(`/parent/children/${other.studentId}/today`)).statusCode).toBe(404)
    expect((await get(`/parent/children/${other.studentId}/fees`)).statusCode).toBe(404)
    expect((await get('/parent/children/00000000-0000-0000-0000-000000000000/fees')).statusCode).toBe(404)
  })

  it('is for parents only', async () => {
    expect((await get('/parent/children', teacherCookie)).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/parent/children' })).statusCode).toBe(401)
  })

  it('shows a child with nothing recorded yet without failing', async () => {
    const res = await get(`/parent/children/${sibling.studentId}/today`)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ attendance: null, week: [], totalDue: 500 })
  })

  it('marks a bill late only once its due date has passed', async () => {
    expect((await get(`/parent/children/${sibling.studentId}/today`)).json().nextDue.late).toBe(true)
    const late = (await get(`/parent/children/${sibling.studentId}/fees`)).json()
    expect(late.dueNow).toEqual([expect.objectContaining({ invoiceNo: 'INV-P-4', late: true })])
    const soon = (await get(`/parent/children/${mine.studentId}/fees`)).json()
    expect(soon.dueNow[0]).toMatchObject({ invoiceNo: 'INV-P-1', late: false })
  })
})
