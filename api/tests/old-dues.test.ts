import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { readAmount } from '../src/modules/students/import-values.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

/** Bringing in what families owed before the school moved to EduNova. */
let app: FastifyInstance
let fixture: Fixture
let bursar: string, teacher: string
let asha: { studentId: string; enrolmentId: string }
let bina: { studentId: string; enrolmentId: string }
let n = 0

const call = (method: 'GET' | 'POST' | 'PUT', url: string, cookie = bursar, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const send = async (rows: object[], dryRun = false, cookie = bursar) => (await call('POST', '/fees/old-dues/import', cookie, { dryRun, rows })).json()
const ledger = async (who = asha) => (await call('GET', `/fees/student/${who.studentId}`)).json()
const pay = (amount: string, who = asha) => call('POST', '/fees/collect', bursar, { studentId: who.studentId, amount, method: 'cash' })
const imports = async () => (await call('GET', '/fees/old-dues')).json().data

beforeAll(async () => {
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  app = await makeApp()
  bursar = await login(app, 'bursar@test.school')
  teacher = await login(app, 'teacher@test.school')
})
beforeEach(async () => {
  n += 1
  asha = await createStudentWithEnrolment({ fixture, admissionNo: `00${n}1`, firstName: 'Asha', sectionId: fixture.sectionA })
  bina = await createStudentWithEnrolment({ fixture, admissionNo: `B-${n}`, firstName: 'Bina', sectionId: fixture.sectionB })
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

it('reads money the way schools write it', () => {
  const read = (t: string) => { const r = readAmount(t); return 'problem' in r ? 'problem' : `${r.amount}${r.advance ? ' advance' : ''}` }
  expect(['1250', '₹1,250.50', 'Rs. 1,25,000/-', 'rs 500', '500 Dr', '১২৫০', '1250.500', '007', '', '-', 'Nil', '0'].map(read))
    .toEqual(['1250', '1250.50', '125000', '500', '500', '1250', '1250.50', '7', '0', '0', '0', '0'])
  expect(['-500', '₹-500', '(500)', '500 Cr', '500cr.'].map(read)).toEqual(Array(5).fill('500 advance'))
  expect(['abc', '12.345', '1250 paid', '(500', '12-05', '123456789', ','].map(read)).toEqual(Array(7).fill('problem'))
})

describe('bringing in old dues', () => {
  it('checks the whole file, then makes one ordinary bill for each due', async () => {
    const rows = [
      { _line: 4, admissionNo: `${n}1`, name: 'Asha Roy', amount: '₹2,500.50', dueDate: '30/04/2026', title: 'Fees of 2025-26' },
      { _line: 5, admissionNo: `b-${n}`, name: 'Das, Bina', amount: '1000' },
      { _line: 6, admissionNo: 'X', name: 'Nobody', amount: '0' },
      { _line: 7, name: 'Total', amount: '3,500.50' },
    ]
    const before = (await db()`select count(*)::int as n from invoice`)[0]!.n
    const checked = await send(rows, true)
    expect(checked).toMatchObject({ dryRun: true, imported: 0, total: '3500.50', students: 2, nothingOwed: 1, problems: [], warnings: [], summary: { validRows: 2, problemRows: 0 } })
    expect((await db()`select count(*)::int as n from invoice`)[0]!.n).toBe(before)

    expect(await send(rows)).toMatchObject({ imported: 2, total: '3500.50' })
    const { invoices, totals } = await ledger()
    expect(invoices).toMatchObject([{ title: 'Fees of 2025-26', dueDate: '2026-04-30', netAmount: '2500.50', status: 'issued', oldDue: true, late: true, planId: null }])
    expect(invoices[0].invoiceNo).toMatch(/^INV\//)
    expect(totals.outstanding).toBe('2500.50')
    expect((await ledger(bina)).invoices).toMatchObject([{ title: 'Old dues', dueDate: schoolDay(), late: false }])
    // Nobody's phone rings for a list moved from one book to another.
    expect(await db()`select 1 from alert where kind = 'fee_due'`).toHaveLength(0)

    // Collected and receipted like any other bill.
    expect((await pay('2500.50')).json().receiptNo).toMatch(/^RCT\//)
    expect((await ledger()).totals.outstanding).toBe('0.00')
    // Not a fee a school can put in a plan.
    expect((await call('GET', '/fees/heads')).json().data.map((h: { name: string }) => h.name)).not.toContain('Old dues')
  })

  it('never brings the same due in twice', async () => {
    const row = { _line: 2, admissionNo: `00${n}1`, amount: '700' }
    const both = await Promise.all([send([row]), send([row])])
    expect(both.map((b) => b.imported).sort()).toEqual([0, 1])
    expect((await ledger()).invoices).toHaveLength(1)
    expect((await send([row], true)).problems[0].message).toContain('was already brought in for this student')
    expect((await send([{ ...row, title: 'Bus 2024-25' }])).imported).toBe(1)
    const twice = await send([{ _line: 2, admissionNo: `B-${n}`, amount: '1' }, { _line: 9, admissionNo: `b-${n}`, amount: '2' }])
    expect(twice).toMatchObject({ imported: 0, problems: [{ row: 9, message: expect.stringContaining('Row 2 is the same student') }] })
  })

  it('saves nothing when one row is wrong, and says what is', async () => {
    const answer = await send([
      { _line: 2, admissionNo: `00${n}1`, amount: '100' },
      { _line: 3, admissionNo: 'NOPE', amount: '100' },
      { _line: 4, admissionNo: `B-${n}`, amount: 'hundred' },
      { _line: 5, amount: '100' },
      { _line: 6, admissionNo: `B-${n}`, amount: '100', dueDate: '31/02/2026' },
      { _line: 7, admissionNo: `B-${n}`, amount: '100', dueDate: '30/04/2062' },
    ])
    expect(answer.imported).toBe(0)
    expect(answer.problems.map((p: { row: number; field: string }) => [p.row, p.field])).toEqual([[3, 'admissionNo'], [4, 'amount'], [5, 'admissionNo'], [6, 'dueDate'], [7, 'dueDate']])
    expect((await ledger()).invoices).toHaveLength(0)
    expect((await call('POST', '/fees/old-dues/import', teacher, { rows: [{}] })).statusCode).toBe(403)
    expect((await call('POST', '/fees/old-dues/take-back', teacher, { at: '2026-01-01 00:00:00', reason: 'Not mine' })).statusCode).toBe(403)
    expect((await call('GET', '/fees/old-dues', teacher)).statusCode).toBe(403)
  })

  it('points out a wrong number, an advance and a child who has left, without stopping', async () => {
    await db()`update enrolment set status = 'withdrawn' where id = ${bina.enrolmentId}`
    const answer = await send([
      { _line: 2, admissionNo: `00${n}1`, name: 'Chand Roy', amount: '100' },
      { _line: 3, admissionNo: `B-${n}`, name: 'Bina', amount: '100' },
      { _line: 4, admissionNo: `B-${n}`, name: 'Bina', amount: '-50' },
    ])
    expect(answer.imported).toBe(2)
    expect(answer.warnings.map((w: { message: string }) => w.message)).toEqual([
      expect.stringMatching(/^00\d+1 is Asha.* here, but your file says Chand Roy/), expect.stringContaining('not in a class this year'), expect.stringContaining('paid ₹50 in advance'),
    ])
  })

  it('leaves the amount alone: no concession, no late fine', async () => {
    await send([{ admissionNo: `00${n}1`, amount: '1000', dueDate: '30/04/2026' }])
    const kind = (await call('POST', '/fees/concessions', bursar, { name: `Half ${n}`, type: 'percent', value: '50' })).json().id
    expect((await call('POST', `/fees/student/${asha.studentId}/concessions`, bursar, { concessionId: kind, reason: 'Sister here' })).json().bills).toBe(0)
    await call('PUT', '/fees/fine-rule', bursar, { type: 'per_day', amount: '10', max: '100', includeLate: true })
    expect((await ledger()).invoices[0]).toMatchObject({ netAmount: '1000.00', fineAmount: '0.00' })
    await call('PUT', '/fees/fine-rule', bursar, { type: 'none' })
  })

  it('shows the parent what it is for', async () => {
    await send([{ admissionNo: `00${n}1`, amount: '1000', title: 'Fees of 2025-26' }])
    await createGuardian({ tenantId: fixture.tenantId, email: `family${n}@test.school`, studentIds: [asha.studentId] })
    const parent = await login(app, `family${n}@test.school`)
    const seen = (await call('GET', `/parent/children/${asha.studentId}/fees`, parent)).json()
    expect(seen.dueNow).toMatchObject([{ title: 'Fees of 2025-26', balance: 1000, fine: 0 }])
  })
})

describe('taking old dues back', () => {
  it('undoes a whole file, except where a family has paid', async () => {
    await send([{ admissionNo: `00${n}1`, amount: '1000' }, { admissionNo: `B-${n}`, amount: '400' }])
    const [latest] = await imports()
    expect(latest).toMatchObject({ bills: 2, total: '1400.00', paid: '0.00', open: 2 })
    await pay('10', bina)
    const url = '/fees/old-dues/take-back'
    const expected = { students: 1, bills: 1, amount: '1000.00', kept: [expect.stringContaining('Bina')] }
    expect((await call('POST', `${url}?preview=true`, bursar, { at: latest.at })).json()).toEqual(expected)
    expect((await ledger()).invoices).toHaveLength(1)
    expect((await call('POST', url, bursar, { at: latest.at })).statusCode).toBe(400)
    expect((await call('POST', url, bursar, { at: latest.at, reason: 'Wrong file' })).json()).toEqual(expected)
    expect((await ledger()).invoices).toHaveLength(0)
    expect((await imports())[0]).toMatchObject({ bills: 1, total: '400.00', open: 0 })
    // Put right, it can come in again.
    expect((await send([{ admissionNo: `00${n}1`, amount: '900' }])).imported).toBe(1)
    const [bill] = (await ledger()).invoices
    expect((await call('POST', url, bursar, { invoiceId: bill.id, reason: 'Paid long ago' })).json()).toMatchObject({ bills: 1, amount: '900.00' })
    expect((await call('POST', url, bursar, { invoiceId: bill.id, reason: 'Paid long ago' })).json().error.code).toBe('not_billed')
  })
})
