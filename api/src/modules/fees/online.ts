import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import {
  checkoutSignatureValid, createOrder, paymentsOfOrder, razorpayMode, webhookSignatureValid, type GatewayPayment,
} from '../../lib/razorpay.js'
import { env } from '../../env.js'
import { assertSchoolWide } from '../../rbac/scope.js'
import { alertFamilies } from '../alerts/alerts.js'
import { recordPayment } from './receipts.js'

/**
 * Paying fees online with Razorpay.
 *
 * The server works out the amount, the gateway takes the money, and a receipt
 * is written only when the gateway itself says "captured". It can say so in
 * three ways (its webhook, the checkout's signed reply, or when we ask) and
 * any of them may come first, twice or late, so all three end in settle().
 */

type Setting = { enabled: boolean; linkedAccountId: string | null; convenienceFee: string }

async function loadSetting(tx: Tx): Promise<Setting> {
  const [row] = await tx<Setting[]>`
    select enabled, linked_account_id as "linkedAccountId", convenience_fee::text as "convenienceFee"
      from online_payment_setting
  `
  return row ?? { enabled: false, linkedAccountId: null, convenienceFee: '0' }
}

/** Live money without the school's own account would pile up in ours. */
const usable = (s: Setting) => s.enabled && (razorpayMode() === 'test' || (razorpayMode() === 'live' && !!s.linkedAccountId))

/** What a parent's fee screen needs to offer the button. */
export async function onlinePaymentOffer(tx: Tx): Promise<{ enabled: boolean; convenienceFee: number; testMode: boolean }> {
  const setting = await loadSetting(tx)
  return { enabled: usable(setting), convenienceFee: Number(setting.convenienceFee), testMode: razorpayMode() === 'test' }
}

type Order = {
  id: string
  session_id: string
  enrolment_id: string
  started_by: string
  invoice_ids: string[]
  amount: string
  total_paise: string
  gateway_order_id: string
  gateway_payment_id: string | null
  status: 'created' | 'paid'
  started_on: string
}

const orderColumns = (tx: Tx) => tx`
  id, session_id, enrolment_id, started_by, invoice_ids, amount::text, gateway_order_id,
  gateway_payment_id, status,
  to_char((select online_payment.created_at at time zone t.timezone from tenant t where t.id = online_payment.tenant_id), 'YYYY-MM-DD') as started_on,
  ((amount + convenience_fee) * 100)::bigint::text as total_paise
`

/** Turns a captured payment into its receipt. Idempotent. */
async function settle(tx: Tx, orderId: string, paid: GatewayPayment, log: FastifyRequest['log']): Promise<void> {
  const [order] = await tx<Order[]>`
    select ${orderColumns(tx)} from online_payment where gateway_order_id = ${orderId} for update
  `
  // Another school's order on the same Razorpay account.
  if (!order) return
  if (order.status === 'paid') {
    if (order.gateway_payment_id !== paid.id) {
      log.error({ orderId, paymentId: paid.id }, 'second payment on a paid order')
      await tx`update online_payment set last_error = ${`Paid again as ${paid.id}. Refund that one.`}, needs_review = true where id = ${order.id}`
    }
    return
  }
  if (paid.status !== 'captured') return
  if (paid.order_id !== orderId || paid.currency !== 'INR' || String(paid.amount) !== order.total_paise) {
    log.error({ orderId, paymentId: paid.id }, 'gateway payment does not match its order')
    await tx`update online_payment set last_error = ${`Payment ${paid.id} does not match this order. Check it in Razorpay.`}, needs_review = true where id = ${order.id}`
    return
  }

  const taken = await recordPayment(tx, {
    enrolmentId: order.enrolment_id,
    sessionId: order.session_id,
    amount: order.amount,
    method: 'online',
    referenceNo: paid.id,
    notes: null,
    // The day the parent paid, not the day the bank told us: a payment made
    // just before midnight must not come back a day's fine short.
    paidOn: order.started_on,
    collectedBy: order.started_by,
    first: order.invoice_ids,
    acceptExcess: true,
  })
  await Promise.all([
    tx`
      update online_payment
         set status = 'paid', gateway_payment_id = ${paid.id}, payment_id = ${taken.paymentId},
             unallocated_amount = ${taken.unallocated}::numeric, paid_at = now(), last_error = null
       where id = ${order.id}
    `,
    alertFamilies(tx, [order.enrolment_id], 'fee_received', { amount: order.amount, receiptNo: taken.receiptNo }, `receipt:${taken.paymentId}`),
  ])
}

/** Asks the gateway what became of an order: covers a lost or late webhook. */
async function refresh(request: FastifyRequest, gatewayOrderId: string): Promise<void> {
  const payments = await paymentsOfOrder(gatewayOrderId)
  const captured = payments.filter((p) => p.status === 'captured')
  await request.tx(async (tx) => {
    for (const p of captured) await settle(tx, gatewayOrderId, p, request.log)
    const failed = payments.find((p) => p.status === 'failed')
    if (!captured.length && failed) await noteFailure(tx, gatewayOrderId, failed)
  })
}

async function noteFailure(tx: Tx, gatewayOrderId: string, p: GatewayPayment) {
  await tx`
    update online_payment set last_error = ${(p.error_description || 'The payment did not go through.').slice(0, 300)}
     where gateway_order_id = ${gatewayOrderId} and status = 'created'
  `
}

/** The signed-in parent's own payment, or 404. */
async function mine(tx: Tx, request: FastifyRequest, id: string) {
  const [row] = await tx<
    { id: string; status: string; gatewayOrderId: string; amount: string; convenienceFee: string; lastError: string | null; receiptNo: string | null }[]
  >`
    select op.id, op.status, op.gateway_order_id as "gatewayOrderId", op.amount::text,
           op.convenience_fee::text as "convenienceFee", op.last_error as "lastError", p.receipt_no as "receiptNo"
      from online_payment op left join payment p on p.id = op.payment_id
     where op.id = ${id} and op.started_by = ${request.requirePrincipal().user.userId}
  `
  if (!row) throw notFound('No such payment.')
  return row
}

const present = (r: Awaited<ReturnType<typeof mine>>) => ({
  id: r.id,
  status: r.status === 'paid' ? 'paid' : r.lastError ? 'failed' : 'pending',
  amount: Number(r.amount),
  convenienceFee: Number(r.convenienceFee),
  receiptNo: r.receiptNo,
  message: r.status === 'paid' ? null : r.lastError,
})

export async function onlinePaymentRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------- parent

  /** Starts a payment for some of a child's open bills, in full. */
  app.post('/parent/children/:studentId/pay', async (request, reply) => {
    const principal = request.requirePrincipal()
    const { studentId } = z.object({ studentId: z.string().uuid() }).parse(request.params)
    const { invoiceIds } = z.object({ invoiceIds: z.array(z.string().uuid()).min(1).max(20) }).parse(request.body)
    const wanted = [...new Set(invoiceIds)].sort()

    const plan = await request.tx(async (tx) => {
      const [[child], setting, [sum]] = await Promise.all([
        tx<{ enrolment_id: string; session_id: string }[]>`
        select e.id as enrolment_id, e.session_id
          from guardian g
          join student_guardian sg on sg.guardian_id = g.id and sg.student_id = ${studentId}
          join student st on st.id = sg.student_id and st.deleted_at is null
          join enrolment e on e.student_id = st.id
          join academic_session s on s.id = e.session_id
         where g.user_id = ${principal.user.userId} and g.deleted_at is null
         order by s.is_current desc, s.start_date desc limit 1
        `,
        loadSetting(tx),
        tx<{ n: string; amount: string; fee_paise: string; total_paise: string }[]>`
        select count(*) as n, coalesce(sum(balance_amount), 0)::text as amount,
               (coalesce(sum(balance_amount), 0) * 100)::bigint::text as fee_paise,
               ((coalesce(sum(balance_amount), 0) + coalesce((select convenience_fee from online_payment_setting), 0)) * 100)::bigint::text as total_paise
          from invoice_balance
         where enrolment_id in (select id from enrolment where student_id = ${studentId}) and balance_amount > 0 and invoice_id in ${tx(wanted)}
        `,
      ])
      // Nothing above is told to anyone before this check.
      if (!child) throw notFound('No such child on your account.')
      if (!usable(setting)) throw conflict('Online payment is not switched on. Please pay at the school office.', 'online_payment_off')
      if (Number(sum!.n) !== wanted.length) {
        throw conflict('One of those fees is already paid. Refresh to see what is left.', 'fees_changed')
      }
      // Tapping Pay again carries on with the same order instead of a second one.
      const [open] = await tx<{ id: string; gateway_order_id: string }[]>`
        select id, gateway_order_id from online_payment
         where enrolment_id = ${child.enrolment_id} and started_by = ${principal.user.userId}
           and status = 'created' and created_at > now() - interval '30 minutes'
           and invoice_ids = ${wanted}::uuid[] and amount = ${sum!.amount}::numeric
           and convenience_fee = ${setting.convenienceFee}::numeric
         order by created_at desc limit 1
      `
      return { child, setting, sum: sum!, open }
    })

    let id = plan.open?.id
    let orderId = plan.open?.gateway_order_id
    if (!id || !orderId) {
      const newId = randomUUID()
      const order = await createOrder({
        receipt: newId,
        totalPaise: Number(plan.sum.total_paise),
        transfer: plan.setting.linkedAccountId
          ? { account: plan.setting.linkedAccountId, paise: Number(plan.sum.fee_paise) }
          : null,
      })
      await request.tx((tx) => tx`
        insert into online_payment (id, tenant_id, session_id, enrolment_id, started_by, invoice_ids, amount, convenience_fee, gateway_order_id)
        values (${newId}, app_current_tenant(), ${plan.child.session_id}, ${plan.child.enrolment_id}, ${principal.user.userId},
                ${wanted}::uuid[], ${plan.sum.amount}::numeric, ${plan.setting.convenienceFee}::numeric, ${order.id})
      `)
      id = newId
      orderId = order.id
    }
    reply.code(201)
    return {
      id,
      orderId,
      keyId: env().RAZORPAY_KEY_ID,
      amount: Number(plan.sum.amount),
      convenienceFee: Number(plan.setting.convenienceFee),
      totalPaise: Number(plan.sum.total_paise),
      testMode: razorpayMode() === 'test',
    }
  })

  /** The checkout's reply. Its signature proves it; the gateway confirms the money. */
  app.post('/parent/payments/:id/confirm', async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z.object({ paymentId: z.string().min(1).max(60), signature: z.string().min(1).max(200) }).parse(request.body)
    const row = await request.tx((tx) => mine(tx, request, id))
    if (row.status !== 'paid') {
      if (razorpayMode() === 'off' || !checkoutSignatureValid(row.gatewayOrderId, body.paymentId, body.signature)) {
        throw badRequest('That payment could not be verified.', 'bad_signature')
      }
      // The webhook still settles it if the gateway cannot be reached now.
      await refresh(request, row.gatewayOrderId).catch((err: unknown) => request.log.warn({ err }, 'could not check the payment'))
    }
    return present(await request.tx((tx) => mine(tx, request, id)))
  })

  app.get('/parent/payments/:id', async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const row = await request.tx((tx) => mine(tx, request, id))
    if (row.status === 'paid' || razorpayMode() === 'off') return present(row)
    await refresh(request, row.gatewayOrderId).catch((err: unknown) => request.log.warn({ err }, 'could not check the payment'))
    return present(await request.tx((tx) => mine(tx, request, id)))
  })

  // ------------------------------------------------------------- office

  app.get('/fees/online', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select op.id, op.status, op.amount::text, op.convenience_fee::text as "convenienceFee",
               op.gateway_order_id as "gatewayOrderId", op.gateway_payment_id as "gatewayPaymentId",
               op.unallocated_amount::text as "unallocatedAmount", op.last_error as "lastError",
               op.created_at as "createdAt", op.paid_at as "paidAt", p.receipt_no as "receiptNo",
               p.status as "receiptStatus",
               trim(st.first_name || ' ' || coalesce(st.last_name, '')) as "studentName", st.admission_no as "admissionNo",
               (op.needs_review or (op.unallocated_amount > 0 and p.status <> 'reversed')) as "needsAttention"
          from online_payment op
          join enrolment e on e.id = op.enrolment_id
          join student st on st.id = e.student_id
          left join payment p on p.id = op.payment_id
         order by op.created_at desc limit 100
      `
      return { data: rows }
    })
  })

  /** For when a parent says "I paid" and no receipt is here. */
  app.post('/fees/online/:id/check', async (request) => {
    assertSchoolWide(request.require('fee.collect').scope)
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const load = (tx: Tx) => tx<{ status: string; gateway_order_id: string }[]>`select status, gateway_order_id from online_payment where id = ${id}`
    const [row] = await request.tx(load)
    if (!row) throw notFound('No such payment.')
    if (razorpayMode() === 'off') throw conflict('Online payment is not connected.', 'online_payment_off')
    await refresh(request, row.gateway_order_id)
    return { id, status: (await request.tx(load))[0]!.status }
  })

  app.get('/fees/online/settings', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => {
      const setting = await loadSetting(tx)
      return {
        ...setting,
        mode: razorpayMode(),
        working: usable(setting),
        canEdit: request.requirePrincipal().roles.includes('superadmin'),
      }
    })
  })

  app.put('/fees/online/settings', async (request) => {
    const principal = request.require('fee.configure')
    if (!principal.roles.includes('superadmin')) throw forbidden('Only BlackPrism can change where online fees are paid.')
    const body = z
      .object({
        enabled: z.boolean(),
        linkedAccountId: z.string().trim().regex(/^acc_[A-Za-z0-9]+$/, 'A Razorpay account id starts with acc_').nullable(),
        convenienceFee: z.union([z.number(), z.string()]).transform(String)
          .refine((v) => /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 500, 'Enter an amount from 0 to 500'),
      })
      .parse(request.body)
    if (body.enabled && razorpayMode() === 'off') throw conflict('Add the Razorpay keys to the server first.', 'online_payment_off')
    if (body.enabled && razorpayMode() === 'live' && !body.linkedAccountId) {
      throw badRequest("Enter the school's Razorpay account id first, so fees reach the school.")
    }
    return request.tx(async (tx) => {
      await tx`
        insert into online_payment_setting (tenant_id, enabled, linked_account_id, convenience_fee)
        values (app_current_tenant(), ${body.enabled}, ${body.linkedAccountId}, ${body.convenienceFee}::numeric)
        on conflict (tenant_id) do update set enabled = excluded.enabled,
          linked_account_id = excluded.linked_account_id, convenience_fee = excluded.convenience_fee
      `
      return { ok: true }
    })
  })

  // ------------------------------------------------------------ gateway

  await app.register(async (hook) => {
    hook.removeContentTypeParser('application/json')
    hook.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) => done(null, body))

    hook.post('/webhooks/razorpay', { config: { public: true } }, async (request, reply) => {
      const signature = request.headers['x-razorpay-signature']
      if (razorpayMode() === 'off' || typeof signature !== 'string' || !Buffer.isBuffer(request.body) ||
          !webhookSignatureValid(request.body, signature)) {
        reply.code(400)
        return { error: { code: 'bad_signature', message: 'Not accepted.' } }
      }
      const event = JSON.parse(request.body.toString('utf8')) as { event?: string; payload?: { payment?: { entity?: GatewayPayment } } }
      const payment = event.payload?.payment?.entity
      // Anything else is acknowledged, or the gateway would keep repeating it.
      if (payment?.order_id) {
        const orderId = payment.order_id
        await request.tx(async (tx) => {
          if (event.event === 'payment.captured' || event.event === 'order.paid') await settle(tx, orderId, payment, request.log)
          else if (event.event === 'payment.failed') await noteFailure(tx, orderId, payment)
        })
      }
      return { ok: true }
    })
  })
}
