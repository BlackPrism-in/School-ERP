import { createHmac } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { loadEnv, resetEnvCache } from '../src/env.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

const KEY_SECRET = 'test-key-secret'
const HOOK_SECRET = 'test-hook-secret'

type Fake = { id: string; order_id: string; amount: number; currency: string; status: string; error_description?: string }

let app: FastifyInstance
let fixture: Fixture
let gateway: Server
let orders: { id: string; body: Record<string, unknown>; auth: string }[] = []
let payments: Fake[] = []
let gatewayDown = false
let owner: string, admin: string, bursar: string, parent: string, father: string, stranger: string
let kid: { studentId: string; enrolmentId: string }
let bills: string[] = []

const call = (method: 'GET' | 'POST' | 'PUT', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })

const hook = (event: string, payment: Fake, secret = HOOK_SECRET) => {
  const body = JSON.stringify({ event, payload: { payment: { entity: payment } } })
  return app.inject({
    method: 'POST', url: '/webhooks/razorpay', payload: body,
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': createHmac('sha256', secret).update(body).digest('hex') },
  })
}
const captured = (orderId: string, amount: number, over: Partial<Fake> = {}): Fake =>
  ({ id: `pay_${orderId.slice(6)}${payments.length}`, order_id: orderId, amount, currency: 'INR', status: 'captured', ...over })
const sign = (orderId: string, paymentId: string, secret = KEY_SECRET) => createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex')
const receipts = () => db()<{ amount: string; reference_no: string; receipt_no: string }[]>`
  select amount::text, reference_no, receipt_no from payment where enrolment_id = ${kid.enrolmentId} order by created_at`
const due = async () => (await call('GET', `/parent/children/${kid.studentId}/fees`, parent)).json()
const pay = (ids: string[], cookie = parent) => call('POST', `/parent/children/${kid.studentId}/pay`, cookie, { invoiceIds: ids })

async function bill(amount: string, dueIn: number): Promise<string> {
  const [u] = await db()<{ id: string }[]>`select id from app_user limit 1`
  const [i] = await db()<{ id: string }[]>`
    insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, due_date, gross_amount, created_by)
    values (${fixture.tenantId}, ${fixture.sessionId}, ${kid.enrolmentId}, ${`T-${Math.random()}`}, current_date + ${dueIn}::int, ${amount}::numeric, ${u!.id}) returning id`
  return i!.id
}

beforeAll(async () => {
  gateway = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      const reply = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
      if (gatewayDown) return reply(500, { error: { code: 'SERVER_ERROR' } })
      if (req.method === 'POST' && req.url === '/orders') {
        const id = `order_${orders.length + 1}x`
        orders.push({ id, body: JSON.parse(raw) as Record<string, unknown>, auth: req.headers.authorization ?? '' })
        return reply(200, { id })
      }
      const m = req.url?.match(/^\/orders\/(\w+)\/payments$/)
      if (m) return reply(200, { items: payments.filter((p) => p.order_id === m[1]) })
      reply(404, {})
    })
  })
  await new Promise<void>((done) => gateway.listen(0, '127.0.0.1', done))
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK_SECRET,
    RAZORPAY_API_URL: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`,
  })
  resetEnvCache()

  fixture = await resetSchool()
  const t = fixture.tenantId
  await createUser({ tenantId: t, email: 'owner@test.school', role: 'superadmin' })
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: t, email: 'bursar@test.school', role: 'accountant' })
  kid = await createStudentWithEnrolment({ fixture, admissionNo: 'P-1', firstName: 'Asha', sectionId: fixture.sectionA })
  const other = await createStudentWithEnrolment({ fixture, admissionNo: 'P-2', firstName: 'Bina', sectionId: fixture.sectionA })
  await createGuardian({ tenantId: t, email: 'parent@test.school', studentIds: [kid.studentId] })
  await createGuardian({ tenantId: t, email: 'father@test.school', studentIds: [kid.studentId] })
  await createGuardian({ tenantId: t, email: 'stranger@test.school', studentIds: [other.studentId] })
  app = await makeApp()
  ;[owner, admin, bursar, parent, father, stranger] = (await Promise.all(
    ['owner', 'admin', 'bursar', 'parent', 'father', 'stranger'].map((n) => login(app, `${n}@test.school`)),
  )) as [string, string, string, string, string, string]
})
afterAll(async () => {
  await app.close()
  await closeDb()
  gateway.close()
})

beforeEach(async () => {
  gatewayDown = false
  orders = []
  payments = []
  await db()`truncate online_payment, payment, payment_allocation, payment_reversal, invoice cascade`
  bills = [await bill('1000.50', 5), await bill('2000.00', 60)]
})

describe('switching it on', () => {
  it('is off until BlackPrism switches it on', async () => {
    expect((await due()).onlinePayment).toBe(false)
    expect((await pay([bills[0]!])).statusCode).toBe(409)
    const body = { enabled: true, linkedAccountId: 'acc_School1', convenienceFee: 15 }
    for (const c of [admin, bursar, parent]) expect((await call('PUT', '/fees/online/settings', c, body)).statusCode).toBe(403)
    expect((await call('PUT', '/fees/online/settings', owner, { ...body, linkedAccountId: 'nonsense' })).statusCode).toBe(400)
    expect((await call('PUT', '/fees/online/settings', owner, { ...body, convenienceFee: 501 })).statusCode).toBe(400)
    expect((await call('PUT', '/fees/online/settings', owner, body)).statusCode).toBe(200)
    expect(await due()).toMatchObject({ onlinePayment: true, convenienceFee: 15, testMode: true })
    expect((await call('GET', '/fees/online/settings', admin)).json()).toMatchObject({ working: true, mode: 'test', canEdit: false })
  })

  it('will not take real money without the school’s own account', async () => {
    process.env.RAZORPAY_KEY_ID = 'rzp_live_abc'
    resetEnvCache()
    try {
      expect((await call('PUT', '/fees/online/settings', owner, { enabled: true, linkedAccountId: null, convenienceFee: 0 })).statusCode).toBe(400)
      await db()`update online_payment_setting set linked_account_id = null`
      expect((await due()).onlinePayment).toBe(false)
      expect((await pay([bills[0]!])).statusCode).toBe(409)
    } finally {
      process.env.RAZORPAY_KEY_ID = 'rzp_test_abc'
      resetEnvCache()
      await db()`update online_payment_setting set linked_account_id = 'acc_School1'`
    }
  })

  it('needs all three keys or none', () => {
    const base = { DATABASE_URL: 'x', TENANT_SLUG: 'x' }
    expect(() => loadEnv({ ...base, RAZORPAY_KEY_ID: 'rzp_test_a' })).toThrow(/together/)
    expect(() => loadEnv({ ...base, RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' })).not.toThrow()
  })
})

describe('paying', () => {
  it('charges what the server says is owed and sends the fee to the school', async () => {
    const res = await pay([bills[0]!])
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ orderId: 'order_1x', keyId: 'rzp_test_abc', amount: 1000.5, convenienceFee: 15, totalPaise: 101550 })
    expect(orders[0]!.body).toMatchObject({
      amount: 101550, currency: 'INR', payment: { capture: 'automatic' },
      transfers: [{ account: 'acc_School1', amount: 100050, currency: 'INR' }],
    })
    expect(orders[0]!.auth).toBe(`Basic ${Buffer.from(`rzp_test_abc:${KEY_SECRET}`).toString('base64')}`)
    // Nothing about the child leaves the school.
    expect(JSON.stringify(orders[0]!.body)).not.toMatch(/Asha|P-1/)
    expect(await receipts()).toEqual([])
  })

  it('reuses the order when Pay is tapped again', async () => {
    const [a, b] = [(await pay([bills[0]!])).json(), (await pay([bills[0]!])).json()]
    expect(b.id).toBe(a.id)
    expect(orders).toHaveLength(1)
    expect((await pay(bills)).json().id).not.toBe(a.id)
  })

  it('owes nothing more when it was paid just before midnight and the bank answers after', async () => {
    await db()`update invoice set issue_date = current_date - 30, due_date = current_date - 10,
                 fine_type = 'per_day', fine_value = 10, fine_max = 500, fine_grace_days = 0 where id = ${bills[0]!}`
    const shown = (await due()).dueNow[0]
    expect(shown.balance - 1000.5).toBe(shown.fine)
    const { orderId, totalPaise } = (await pay([bills[0]!])).json()
    // As if all of that happened yesterday: today's fine is a day more.
    await db()`update online_payment set created_at = created_at - interval '1 day'`
    await db()`update invoice set due_date = due_date - 1 where id = ${bills[0]!}`
    await hook('payment.captured', captured(orderId, totalPaise))
    expect((await due()).dueNow).toEqual([])
    const [paid] = await db()`select paid_on < current_date + 1 as ok, amount::text from payment`
    expect(paid).toEqual({ ok: true, amount: shown.balance.toFixed(2) })
    expect(await db()`select unallocated_amount::text as n from online_payment where status = 'paid'`).toEqual([{ n: '0.00' }])
  })

  it('is for your own child’s open fees only', async () => {
    expect((await pay([bills[0]!], stranger)).statusCode).toBe(404)
    expect((await pay([bills[0]!], bursar)).statusCode).toBe(404)
    expect((await pay([bills[0]!, '00000000-0000-4000-8000-000000000000'])).statusCode).toBe(409)
    expect(orders).toHaveLength(0)
  })

  it('writes one receipt however often the gateway says it', async () => {
    const { id, orderId } = (await pay([bills[1]!])).json()
    const p = captured(orderId, 201500)
    payments = [p]
    await Promise.all([hook('payment.captured', p), hook('order.paid', p), hook('payment.captured', p),
      call('POST', `/parent/payments/${id}/confirm`, parent, { paymentId: p.id, signature: sign(orderId, p.id) })])
    const rows = await receipts()
    expect(rows).toEqual([expect.objectContaining({ amount: '2000.00', reference_no: p.id })])
    expect((await call('GET', `/parent/payments/${id}`, parent)).json()).toMatchObject({ status: 'paid', receiptNo: rows[0]!.receipt_no })
    // The bill they chose is cleared, though another is older.
    const after = await due()
    expect(after.dueNow).toHaveLength(1)
    expect(after.upcoming).toEqual([])
    expect((await call('GET', `/fees/student/${kid.studentId}`, bursar)).json().payments[0]).toMatchObject({ method: 'online', collectedBy: 'Paid online' })
    // Its paper: nobody at the counter took it, and test money says so.
    const { id: paymentId } = after.receipts[0]
    expect((await call('GET', `/parent/children/${kid.studentId}/receipt/${paymentId}`, parent)).json()).toMatchObject({
      amount: '2000.00', convenienceFee: '15.00', online: true, test: true, receivedBy: null, referenceNo: p.id, unallocated: null,
      lines: [{ amount: '2000.00' }],
    })
  })

  it('never believes an unsigned or wrongly signed message', async () => {
    const { id, orderId } = (await pay([bills[0]!])).json()
    const p = captured(orderId, 101550)
    expect((await hook('payment.captured', p, 'wrong-secret')).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/webhooks/razorpay', payload: { event: 'payment.captured' } })).statusCode).toBe(400)
    expect((await call('POST', `/parent/payments/${id}/confirm`, parent, { paymentId: p.id, signature: sign(orderId, p.id, 'x') })).statusCode).toBe(400)
    // Signed by the checkout, but the gateway has no such money.
    expect((await call('POST', `/parent/payments/${id}/confirm`, parent, { paymentId: p.id, signature: sign(orderId, p.id) })).json().status).toBe('pending')
    expect(await receipts()).toEqual([])
  })

  it('finds a payment whose message got lost', async () => {
    const { id, orderId } = (await pay([bills[0]!])).json()
    payments = [captured(orderId, 101550)]
    expect((await call('GET', `/parent/payments/${id}`, parent)).json().status).toBe('paid')
    expect(await receipts()).toHaveLength(1)
  })

  it('lets the office look for it too, and nobody else', async () => {
    const { id, orderId } = (await pay([bills[0]!])).json()
    payments = [captured(orderId, 101550)]
    expect((await call('POST', `/fees/online/${id}/check`, parent)).statusCode).toBe(403)
    expect((await call('GET', '/fees/online', parent)).statusCode).toBe(403)
    expect((await call('GET', `/parent/payments/${id}`, father)).statusCode).toBe(404)
    expect((await call('POST', `/fees/online/${id}/check`, bursar)).json().status).toBe('paid')
  })

  it('says why it failed, and accepts a second try', async () => {
    const { id, orderId } = (await pay([bills[0]!])).json()
    const failed = captured(orderId, 101550, { status: 'failed', error_description: 'Payment was declined by the bank' })
    payments = [failed]
    await hook('payment.failed', failed)
    expect((await call('GET', `/parent/payments/${id}`, parent)).json()).toMatchObject({ status: 'failed', message: 'Payment was declined by the bank' })
    expect((await call('GET', '/fees/online', bursar)).json().data[0].needsAttention).toBe(false)
    await hook('payment.captured', captured(orderId, 101550, { id: 'pay_second' }))
    await hook('payment.failed', failed)
    expect((await call('GET', `/parent/payments/${id}`, parent)).json()).toMatchObject({ status: 'paid', message: null })
  })

  it('refuses a different amount or currency, and flags it', async () => {
    const { orderId } = (await pay([bills[0]!])).json()
    await hook('payment.captured', captured(orderId, 100))
    await hook('payment.captured', captured(orderId, 101550, { currency: 'USD' }))
    expect(await receipts()).toEqual([])
    expect((await call('GET', '/fees/online', bursar)).json().data[0]).toMatchObject({ status: 'created', needsAttention: true })
  })

  it('acknowledges another school’s order without touching anything', async () => {
    expect((await hook('payment.captured', captured('order_elsewhere', 500))).statusCode).toBe(200)
    expect(await receipts()).toEqual([])
  })

  it('still gives a receipt when the office took cash meanwhile, and flags the extra', async () => {
    const { orderId } = (await pay([bills[1]!])).json()
    expect((await call('POST', '/fees/collect', bursar, { studentId: kid.studentId, amount: '2500.50', method: 'cash' })).statusCode).toBe(201)
    await hook('payment.captured', captured(orderId, 201500))
    expect((await receipts()).map((r) => r.amount)).toEqual(['2500.50', '2000.00'])
    const [row] = (await call('GET', '/fees/online', bursar)).json().data
    expect(row).toMatchObject({ unallocatedAmount: '1500.00', needsAttention: true })
    const online = (await due()).receipts.find((r: { method: string }) => r.method === 'online')
    expect((await call('GET', `/parent/children/${kid.studentId}/receipt/${online.id}`, parent)).json()).toMatchObject({ unallocated: '1500.00', lines: [{ amount: '500.00' }] })
    const [b] = await db()<{ n: string }[]>`select coalesce(sum(balance_amount), 0)::text as n from invoice_balance where enrolment_id = ${kid.enrolmentId}`
    expect(Number(b!.n)).toBe(0)
  })

  it('does not let two people at the counter collect the same fee twice', async () => {
    const both = await Promise.all([1, 2].map(() => call('POST', '/fees/collect', bursar, { studentId: kid.studentId, amount: '3000.50', method: 'cash' })))
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 400])
  })

  it('keeps nothing when the gateway refuses the order', async () => {
    gatewayDown = true
    expect((await pay([bills[0]!])).statusCode).toBe(502)
    expect((await call('GET', '/fees/online', bursar)).json().data).toEqual([])
  })
})
