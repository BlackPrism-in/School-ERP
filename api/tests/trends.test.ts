import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

/** The year month by month. Every date hangs on today, so it holds whenever it runs. */
let app: FastifyInstance
let fixture: Fixture
const cookies: Record<string, string> = {}
let asha: { studentId: string; enrolmentId: string }
let bina: { studentId: string; enrolmentId: string }
let lastYear: string
let marker: string

const get = (who: string, query = '') => app.inject({ method: 'GET', url: `/reports/trends${query}`, headers: { cookie: cookies[who]! } })
const post = (url: string, payload: object, who = 'bursar') => app.inject({ method: 'POST', url, headers: { cookie: cookies[who]! }, payload })
const ago = async (days: number) => (await db()`select to_char((now() at time zone 'Asia/Kolkata')::date - ${days}::int, 'DD/MM/YYYY') as d`)[0]!.d as string
const mark = (who: { enrolmentId: string }, daysAgo: number, status: string) => db()`
  insert into attendance_record (tenant_id, session_id, enrolment_id, date, status, marked_by)
  select tenant_id, session_id, id, (now() at time zone 'Asia/Kolkata')::date - ${daysAgo}::int, ${status}, ${marker} from enrolment where id = ${who.enrolmentId}
`

beforeAll(async () => {
  fixture = await resetSchool()
  // A year that started 200 days ago, and the one before it.
  await db()`update academic_session set start_date = (now() at time zone 'Asia/Kolkata')::date - 200, end_date = (now() at time zone 'Asia/Kolkata')::date + 100 where is_current`
  lastYear = (await db()`
    insert into academic_session (tenant_id, name, start_date, end_date, is_current, status)
    select tenant_id, 'Last year', start_date - 365, start_date - 1, false, 'closed' from academic_session where is_current returning id
  `)[0]!.id as string
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  marker = (await createUser({ tenantId: fixture.tenantId, email: 'head@test.school', role: 'admin' })) as string
  app = await makeApp()
  asha = await createStudentWithEnrolment({ fixture, admissionNo: 'T1', firstName: 'Asha', sectionId: fixture.sectionA })
  bina = await createStudentWithEnrolment({ fixture, admissionNo: 'T2', firstName: 'Bina', sectionId: fixture.sectionB })
  await createGuardian({ tenantId: fixture.tenantId, email: 'family@test.school', studentIds: [asha.studentId] })
  for (const who of ['bursar', 'teacher', 'head', 'family']) cookies[who] = await login(app, `${who}@test.school`)
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('trends', () => {
  it('is empty, not wrong, before anything happens', async () => {
    const body = (await get('head')).json()
    expect(body.fees).toMatchObject({ collected: '0.00', before: null, unpaid: { total: '0.00', late: '0.00' } })
    expect(body.attendance).toMatchObject({ percentage: null, recent: null, low: { students: 0, of: 0 }, classes: [] })
    expect(body.fees.months).toHaveLength(body.attendance.months.length)
    expect(body.fees.months.length).toBeGreaterThanOrEqual(10)
  })

  it('adds up what came in, what fell due and how late the rest is', async () => {
    const rows = await Promise.all([[120, '100.50'], [60, '200'], [10, '300'], [-20, '400']].map(async ([days, amount], n) => ({ _line: n + 2, admissionNo: 'T1', amount, title: `Due ${n}`, dueDate: await ago(days as number) })))
    expect((await post('/fees/old-dues/import', { dryRun: false, rows: [...rows, { _line: 9, admissionNo: 'T2', amount: '50', title: 'Due', dueDate: await ago(10) }] })).json().imported).toBe(5)
    const paid = (await post('/fees/collect', { studentId: asha.studentId, amount: '150.50', method: 'cash' })).json()
    expect(paid.receiptNo).toBeTruthy()
    const wrong = (await post('/fees/collect', { studentId: bina.studentId, amount: '20', method: 'cash' })).json()
    expect((await post(`/fees/payments/${wrong.paymentId}/reverse`, { reason: 'Typed twice' }, 'head')).statusCode).toBe(200)
    // Last year, before and after the same day of the year.
    await db()`alter table payment disable trigger user`
    await db()`
      insert into payment (tenant_id, session_id, enrolment_id, receipt_no, paid_on, amount, method, collected_by)
      select e.tenant_id, ${lastYear}, e.id, 'OLD/' || d, s.start_date + d, 40, 'cash', ${marker} from enrolment e, academic_session s, unnest(array[100, 300]) d where e.id = ${asha.enrolmentId} and s.id = ${lastYear}
    `
    await db()`alter table payment enable trigger user`

    const { fees } = (await get('bursar')).json()
    expect(fees.collected).toBe('150.50')
    expect(fees.before).toEqual({ name: 'Last year', collected: '40.00', difference: '110.50' })
    const sum = (k: string) => fees.months.reduce((n: number, m: Record<string, string>) => n + Number(m[k]), 0)
    expect([sum('collected'), sum('due'), sum('paid'), sum('unpaid')]).toEqual([150.5, 1050.5, 150.5, 900])
    // The oldest was paid first, so the rest of it sits at 31 to 90 days.
    expect(fees.unpaid).toEqual({
      total: '900.00', late: '500.00',
      parts: [{ late: 'not_due', amount: '400.00', students: 1 }, { late: 'to_30', amount: '350.00', students: 2 }, { late: 'to_90', amount: '150.00', students: 1 }, { late: 'over_90', amount: '0.00', students: 0 }],
    })

    const old = (await get('bursar', `?sessionId=${lastYear}`)).json()
    expect(old.fees).toMatchObject({ collected: '80.00', before: null, unpaid: null })
  })

  it('counts attendance as the class report does', async () => {
    for (const [days, status] of [[100, 'present'], [99, 'absent'], [98, 'absent'], [3, 'late'], [2, 'half_day'], [1, 'leave']] as const) await mark(asha, days, status)
    for (const days of [100, 2]) await mark(bina, days, 'present')
    const { attendance } = (await get('head')).json()
    // Asha 2.5 of 5, Bina 2 of 2. In the last 30 days 1.5 of 2, and 1 of 1.
    expect(attendance).toMatchObject({ percentage: 64.3, recent: 83.3, low: { below: 75, students: 1, of: 2 } })
    expect(attendance.classes).toMatchObject([
      { name: 'Grade 10 A', percentage: 50, recent: 75, low: 1, students: 1 }, { name: 'Grade 10 B', percentage: 100, recent: 100, low: 0, students: 1 },
    ])
    expect(attendance.months.reduce((n: number, m: { days: number }) => n + m.days, 0)).toBe(6)
  })

  it('shows each person only their half, and nobody else anything', async () => {
    const head = (await get('head')).json()
    expect(head.fees && head.attendance).toBeTruthy()
    expect((await get('bursar')).json().attendance).toBeNull()
    expect((await get('teacher')).statusCode).toBe(403)
    expect((await get('family')).statusCode).toBe(403)
    expect((await get('head', '?sessionId=00000000-0000-4000-8000-000000000000')).statusCode).toBe(404)
  })
})
