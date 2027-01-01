import type { Tx } from '../../db/client.js'
import { badRequest } from '../../lib/errors.js'

/** Gapless numbering, per migration 0001. Creates the counter on first use. */
export async function nextNumber(tx: Tx, scope: string, scopeKey: string, prefix: string): Promise<string> {
  await tx`
    insert into document_sequence (tenant_id, scope, scope_key, prefix, padding)
    values (app_current_tenant(), ${scope}, ${scopeKey}, ${prefix}, 5)
    on conflict (tenant_id, scope, scope_key) do nothing
  `
  const [row] = await tx<{ n: string }[]>`
    select next_document_number(app_current_tenant(), ${scope}, ${scopeKey}) as n
  `
  return row!.n
}

/**
 * Invoice status is derived from the balance view, so it can never disagree
 * with the payments actually recorded against it.
 */
export async function refreshInvoiceStatuses(tx: Tx, enrolmentId: string) {
  await tx`
    update invoice i
       set status = case
             when b.balance_amount <= 0 then 'paid'
             when b.paid_amount > 0 then 'partly_paid'
             else 'issued'
           end
      from invoice_balance b
     where b.invoice_id = i.id
       and i.enrolment_id = ${enrolmentId}
       and i.status <> 'cancelled'
  `
}

/**
 * Takes one payment: one receipt, spread over what is owed, oldest first.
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
  // One payment at a time per student, or two taken together could both see
  // the same balance and pay it twice.
  await tx`select 1 from enrolment where id = ${input.enrolmentId} for update`

  const outstanding = await tx<{ invoice_id: string; balance_amount: string }[]>`
    select invoice_id, balance_amount::text
      from invoice_balance
     where enrolment_id = ${input.enrolmentId} and balance_amount > 0
     order by (invoice_id = any(${input.first ?? []}::uuid[])) desc, due_date, invoice_no
  `

  if (!input.acceptExcess) {
    if (!outstanding.length) throw badRequest('That student has nothing outstanding.', 'nothing_due')
    // Comparison in SQL, not JavaScript — floats must never touch money.
    const [check] = await tx<{ total: string; over: boolean }[]>`
      select coalesce(sum(balance_amount), 0)::text as total,
             ${input.amount}::numeric > coalesce(sum(balance_amount), 0) as over
        from invoice_balance where enrolment_id = ${input.enrolmentId}
    `
    if (check!.over) {
      throw badRequest(
        `That is more than the ₹${check!.total} outstanding. Collect the exact amount or less.`,
        'overpayment',
      )
    }
  }

  const receiptNo = await nextNumber(tx, 'receipt', input.sessionId, 'RCT/')
  const [payment] = await tx<{ id: string }[]>`
    insert into payment (tenant_id, session_id, enrolment_id, receipt_no, paid_on,
                         amount, method, reference_no, notes, collected_by)
    values (app_current_tenant(), ${input.sessionId}, ${input.enrolmentId}, ${receiptNo},
            ${input.paidOn}, ${input.amount}::numeric, ${input.method},
            ${input.referenceNo}, ${input.notes}, ${input.collectedBy})
    returning id
  `

  let remaining = input.amount
  const allocations: { invoiceId: string; amount: string }[] = []
  for (const invoice of outstanding) {
    const [step] = await tx<{ apply: string; left: string }[]>`
      select least(${remaining}::numeric, ${invoice.balance_amount}::numeric)::text as apply,
             greatest(${remaining}::numeric - ${invoice.balance_amount}::numeric, 0)::text as left
    `
    if (Number(step!.apply) <= 0) break
    await tx`
      insert into payment_allocation (tenant_id, payment_id, invoice_id, amount)
      values (app_current_tenant(), ${payment!.id}, ${invoice.invoice_id}, ${step!.apply}::numeric)
    `
    allocations.push({ invoiceId: invoice.invoice_id, amount: step!.apply })
    remaining = step!.left
  }

  await refreshInvoiceStatuses(tx, input.enrolmentId)
  return { paymentId: payment!.id, receiptNo, allocations, unallocated: remaining }
}
