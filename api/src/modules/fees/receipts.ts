import { randomUUID } from 'node:crypto'
import type { Tx } from '../../db/client.js'
import { badRequest } from '../../lib/errors.js'

type Series = 'receipt' | 'invoice' | 'reversal' | 'transfer' | 'bonafide'
const PREFIX: Record<Series, string> = { receipt: 'RCT', invoice: 'INV', reversal: 'REV', transfer: 'TC', bonafide: 'BC' }

/**
 * Creates the year's counter on first use. The year is part of the number
 * (RCT/2026-27/00001): each year counts from one again, and a number must
 * never come round twice. A counter that already exists keeps its own style.
 */
export function startSeries(tx: Tx, scope: Series, sessionId: string) {
  return tx`
    insert into document_sequence (tenant_id, scope, scope_key, prefix, padding)
    select app_current_tenant(), ${scope}, s.id::text, ${PREFIX[scope]} || '/' || s.name || '/', 5
      from academic_session s where s.id = ${sessionId}
    on conflict (tenant_id, scope, scope_key) do nothing
  `.execute()
}

/** Gapless numbering, per migration 0001. */
export async function nextNumber(tx: Tx, scope: Series, sessionId: string): Promise<string> {
  await startSeries(tx, scope, sessionId)
  const [row] = await tx<{ n: string }[]>`
    select next_document_number(app_current_tenant(), ${scope}, ${sessionId}) as n
  `
  return row!.n
}

/** Every year this student has been here: dues follow the child, not the class. */
export const allYearsOf = (tx: Tx, enrolmentId: string) => tx`
  (select e2.id from enrolment e1 join enrolment e2 on e2.student_id = e1.student_id where e1.id = ${enrolmentId})
`

/** One change to a student's money at a time, or two could both see the same balance. */
export const lockStudentFees = (tx: Tx, enrolmentId: string) => tx`
  select 1 from enrolment where id in ${allYearsOf(tx, enrolmentId)} order by id for update
`

/**
 * Invoice status is derived from the balance view, so it can never disagree
 * with the payments actually recorded against it.
 */
export async function refreshInvoiceStatuses(tx: Tx, which: { enrolmentId: string } | { invoiceIds: string[] }) {
  if ('invoiceIds' in which && !which.invoiceIds.length) return
  // Sent at once, so it keeps its place among queries sent together.
  await tx`
    update invoice i
       set status = b.status
      from (
        select invoice_id,
               case when balance_amount <= 0 then 'paid' when paid_amount > 0 then 'partly_paid' else 'issued' end as status
          from invoice_balance
         where ${'enrolmentId' in which ? tx`enrolment_id in ${allYearsOf(tx, which.enrolmentId)}` : tx`invoice_id in ${tx(which.invoiceIds)}`}
      ) b
     where b.invoice_id = i.id and i.status <> b.status and i.status <> 'cancelled'
  `.execute()
}

/**
 * Takes one payment: one receipt, spread over what is owed, oldest first,
 * last year's bills included. On each bill the fee is paid before its fine.
 *
 * At the counter, more than is owed is refused. Money from the gateway has
 * already left the parent's account, so it always gets its receipt; whatever
 * has no invoice left to go to comes back as `unallocated` for the office.
 */
export async function recordPayment(
  tx: Tx,
  input: {
    enrolmentId: string
    sessionId: string
    amount: string
    method: string
    referenceNo: string | null
    notes: string | null
    paidOn: string
    collectedBy: string
    /** Invoices to clear before any others. */
    first?: string[]
    acceptExcess?: boolean
  },
): Promise<{ paymentId: string; receiptNo: string; allocations: { invoiceId: string; amount: string }[]; unallocated: string }> {
  await lockStudentFees(tx, input.enrolmentId)

  if (!input.acceptExcess) {
    // Comparison in SQL, not JavaScript — floats must never touch money.
    const [check] = await tx<{ open: number; total: string; over: boolean }[]>`
      select count(*) filter (where balance_amount > 0)::int as open, coalesce(sum(balance_amount), 0)::text as total,
             ${input.amount}::numeric > coalesce(sum(balance_amount), 0) as over
        from invoice_balance where enrolment_id in ${allYearsOf(tx, input.enrolmentId)}
    `
    if (!check!.open) throw badRequest('That student has nothing outstanding.', 'nothing_due')
    if (check!.over) {
      throw badRequest(
        `That is more than the ₹${check!.total} outstanding. Collect the exact amount or less.`,
        'overpayment',
      )
    }
  }

  /*
   * Sent together, run in this order. From the moment a number is taken until
   * the commit, every other receipt in the school waits, so nothing here may
   * stop for an answer: the database can be 60 ms away. Each one needs its
   * .execute(): without it a query is only sent once something waits for it,
   * and the order is lost.
   */
  const paymentId = randomUUID()
  const [, [payment], allocations, , [rest]] = await Promise.all([
    startSeries(tx, 'receipt', input.sessionId),
    tx<{ receipt_no: string }[]>`
      insert into payment (id, tenant_id, session_id, enrolment_id, receipt_no, paid_on,
                           amount, method, reference_no, notes, collected_by)
      values (${paymentId}, app_current_tenant(), ${input.sessionId}, ${input.enrolmentId},
              next_document_number(app_current_tenant(), 'receipt', ${input.sessionId}),
              ${input.paidOn}, ${input.amount}::numeric, ${input.method},
              ${input.referenceNo}, ${input.notes}, ${input.collectedBy})
      returning receipt_no
    `.execute(),
    tx<{ invoiceId: string; amount: string }[]>`
      insert into payment_allocation (tenant_id, payment_id, invoice_id, amount)
      select app_current_tenant(), ${paymentId}, invoice_id, least(balance_amount, ${input.amount}::numeric - before)
        from (
          select invoice_id, balance_amount, turn, sum(balance_amount) over (order by turn) - balance_amount as before
            from (
              select invoice_id, balance_amount,
                     row_number() over (order by (invoice_id = any(${input.first ?? []}::uuid[])) desc, due_date, invoice_no) as turn
                from invoice_balance
               where enrolment_id in ${allYearsOf(tx, input.enrolmentId)} and balance_amount > 0
            ) owed
        ) in_turn
       where before < ${input.amount}::numeric
       order by turn
      returning invoice_id as "invoiceId", amount::text
    `.execute(),
    refreshInvoiceStatuses(tx, { enrolmentId: input.enrolmentId }),
    tx<{ unallocated: string }[]>`
      select (p.amount - coalesce((select sum(a.amount) from payment_allocation a where a.payment_id = p.id), 0))::text as unallocated
        from payment p where p.id = ${paymentId}
    `.execute(),
  ])
  return { paymentId, receiptNo: payment!.receipt_no, allocations: [...allocations], unallocated: rest!.unallocated }
}
