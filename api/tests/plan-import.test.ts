import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

/** The school's fee chart, from Excel to fee plans. */
let app: FastifyInstance
let fixture: Fixture
let bursar: string, teacher: string
let className: string, year: string, day: (n: number) => string

const call = (method: 'GET' | 'POST', url: string, cookie = bursar, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const send = async (rows: object[], dryRun = false) => (await call('POST', '/fees/structures/import', bursar, { dryRun, rows })).json()
const plans = async () => (await call('GET', '/fees/structures')).json().data

beforeAll(async () => {
  fixture = await resetSchool()
  app = await makeApp()
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  bursar = await login(app, 'bursar@test.school')
  teacher = await login(app, 'teacher@test.school')
  const [c] = await db()`select cl.name from section s join class_level cl on cl.id = s.class_level_id where s.id = ${fixture.sectionA}`
  const [y] = await db()`select name, to_char(end_date, 'YYYY') as y from academic_session where is_current`
  className = c!.name as string
  year = y!.name as string
  const dates = await db()`select to_char(start_date + n * 30, 'DD/MM/YYYY') as d from academic_session, generate_series(0, 11) n where is_current order by n`
  day = (n) => dates[n]!.d as string
})
// Each test starts with no fees at all.
beforeEach(() => db()`truncate fee_head, fee_structure cascade`)
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('bringing in a fee chart', () => {
  it('makes a plan for each class, with its payments in order and its new fee types', async () => {
    await call('POST', '/fees/heads', bursar, { name: 'Tuition fee' })
    const rows = [
      { _line: 3, className, payment: 'Second', dueDate: day(3), fees: { 'TUITION FEE': '₹1,200/-', 'Exam fee': '300.50' } },
      { _line: 4, className, payment: 'First', dueDate: day(0), fees: { 'TUITION FEE': '1200', 'Exam fee': '-' } },
      { _line: 5, plan: 'Bus', dueDate: day(1), fees: { 'TUITION FEE': '', 'Exam fee': '', Bus: '500' } },
      { _line: 6, className: 'Total', fees: { 'TUITION FEE': '2400' } },
    ]
    const checked = await send(rows, true)
    expect(checked).toMatchObject({ imported: 0, problems: [], newFees: ['Bus', 'Exam fee'], summary: { validRows: 2 } })
    expect(await plans()).toHaveLength(0)

    expect((await send(rows)).imported).toBe(2)
    const made = await plans()
    expect(made).toMatchObject([
      { name: 'Bus', className: null, totalAmount: '500.00', instalments: [{ name: 'Full payment' }] },
      { name: `${className} fees ${year}`, className, totalAmount: '2700.50', status: 'published', assignedCount: 0, instalments: [{ name: 'First', amount: '1200.00' }, { name: 'Second', amount: '1500.50' }] },
    ])
    expect((await call('GET', '/fees/heads')).json().data.map((h: { name: string }) => h.name)).toEqual(['Bus', 'Exam fee', 'Tuition fee'])

    // Billed like a plan made by hand.
    const child = await createStudentWithEnrolment({ fixture, admissionNo: 'P1', firstName: 'Asha', sectionId: fixture.sectionA })
    expect((await call('POST', '/fees/assign', bursar, { sectionId: fixture.sectionA, feeStructureId: made[1].id })).json().created).toBeGreaterThan(0)
    expect((await call('GET', `/fees/student/${child.studentId}`)).json().totals.outstanding).toBe('2700.50')
  })

  it('is not saved twice, even by two people at once', async () => {
    const rows = [{ _line: 2, className, dueDate: day(0), fees: { Tuition: '100' } }]
    const both = await Promise.all([send(rows), send(rows)])
    expect(both.map((b) => b.imported).sort()).toEqual([0, 1])
    expect((await send(rows, true)).problems[0].message).toContain('There is already a plan called')
    expect(await plans()).toHaveLength(1)
  })

  it('keeps one name for the whole chart apart by class', async () => {
    const answer = await send([
      { _line: 2, plan: 'Term 1', className, dueDate: day(0), fees: { Tuition: '100' } },
      { _line: 3, plan: 'Term 1', className: 'All classes', dueDate: day(0), fees: { Tuition: '50' } },
    ], true)
    expect(answer.problems).toEqual([])
    expect(answer.plans.map((p: { name: string }) => p.name)).toEqual(['Term 1, any class', `Term 1, ${className}`])
  })

  it('saves nothing when one row is wrong, and says what is', async () => {
    const answer = await send([
      { _line: 2, className, dueDate: day(0), fees: { Tuition: '100' } },
      { _line: 3, className: 'Class 99', dueDate: day(0), fees: { Tuition: '100' } },
      { _line: 4, className, dueDate: day(0), fees: { Tuition: '200' } },
      { _line: 5, className, dueDate: day(1), fees: { Tuition: 'free' } },
      { _line: 6, className, dueDate: '01/01/2001', fees: { Tuition: '100' } },
      { _line: 7, className, fees: { Tuition: '100' } },
      { _line: 8, className, dueDate: day(2), fees: { Tuition: '-100' } },
      { _line: 9, className, dueDate: day(2), fees: { Tuition: '0' } },
      { _line: 10, dueDate: day(2), fees: { Tuition: '100' } },
    ])
    expect(answer.imported).toBe(0)
    expect(answer.problems.map((p: { row: number; field: string }) => [p.row, p.field])).toEqual([
      [3, 'className'], [4, 'dueDate'], [5, 'Tuition'], [6, 'dueDate'], [7, 'dueDate'], [8, 'Tuition'], [9, 'amount'], [10, 'className'],
    ])
    expect(await plans()).toHaveLength(0)
    expect((await call('GET', '/fees/heads')).json().data).toHaveLength(0)
    expect((await call('POST', '/fees/structures/import', teacher, { rows: [{}] })).statusCode).toBe(403)
  })
})
