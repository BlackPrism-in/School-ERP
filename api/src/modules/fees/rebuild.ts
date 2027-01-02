import type { FastifyRequest } from 'fastify'
import type { Tx } from '../../db/client.js'
import { refreshInvoiceStatuses } from './receipts.js'

/**
 * A bill nobody has paid anything on follows its plan and the student's
 * concessions. Once any money is on it, it stays as it is for good: the
 * family holds a receipt that says so.
 *
 * Billing a class, giving a concession and correcting a plan all end here, so
 * they cannot come to different answers.
 */

/** Nothing paid on it, and not taken back. A bounced payment does not count. */
export const untouched = (tx: Tx) => tx`
  i.status <> 'cancelled' and not exists (
    select 1 from payment_allocation pa join payment pay on pay.id = pa.payment_id and pay.status = 'completed'
     where pa.invoice_id = i.id)
`

/** One change to these students' money at a time. Taken in the same order by everyone. */
export const lockEnrolments = (tx: Tx, enrolmentIds: string[]) => tx`
  select 1 from enrolment where id = any(${enrolmentIds}::uuid[]) order by id for update
`

/**
 * Brings every untouched bill of these enrolments into line. Hold the lock
 * first. Nothing is written where nothing changes, so the history stays quiet.
 *
 * At most one concession applies to a fee: the one given for that fee, or else
 * the one for all fees. A fixed amount is for the whole year, whatever number
 * of fees and plans it covers: it comes off the earliest bills until it is
 * used up, counting what bills already paid have had.
 */
export async function rebuildBills(tx: Tx, enrolmentIds: string[]): Promise<void> {
  if (!enrolmentIds.length) return
  // Joined step by step rather than through one shared list: right after a
  // class is billed Postgres has no statistics yet, and it would compare every
  // bill with every other.
  const mine = tx`i.enrolment_id = any(${enrolmentIds}::uuid[]) and ${untouched(tx)}`
  await tx`
    delete from invoice_line il using invoice i
     where i.id = il.invoice_id and i.fee_instalment_id is not null and ${mine}
       and not exists (select 1 from fee_structure_item fsi
                        where fsi.fee_instalment_id = i.fee_instalment_id and fsi.fee_head_id = il.fee_head_id)
  `
  await tx`
    update invoice_line il set gross_amount = fsi.amount, concession_amount = 0
      from invoice i join fee_structure_item fsi on fsi.fee_instalment_id = i.fee_instalment_id
     where i.id = il.invoice_id and fsi.fee_head_id = il.fee_head_id and il.gross_amount <> fsi.amount and ${mine}
  `
  await tx`
    insert into invoice_line (tenant_id, invoice_id, fee_head_id, description, gross_amount)
    select app_current_tenant(), i.id, fsi.fee_head_id, fh.name, fsi.amount
      from invoice i
      join fee_structure_item fsi on fsi.fee_instalment_id = i.fee_instalment_id
      join fee_head fh on fh.id = fsi.fee_head_id
     where ${mine}
       and not exists (select 1 from invoice_line il where il.invoice_id = i.id and il.fee_head_id = fsi.fee_head_id)
  `

  await tx`
    with line as (
      select il.id, il.gross_amount, il.concession_amount, il.description,
             coalesce(fi.due_date, i.due_date) as due_date, i.invoice_no, ${untouched(tx)} as open,
             c.given_id, c.discount_type, c.value
        from invoice i
        join invoice_line il on il.invoice_id = i.id
        left join fee_instalment fi on fi.id = i.fee_instalment_id
        left join lateral (
          select sc.id as given_id, c.discount_type, c.value
            from student_concession sc join concession c on c.id = sc.concession_id
           where sc.enrolment_id = i.enrolment_id
             and (sc.fee_head_id is null or sc.fee_head_id = il.fee_head_id)
           order by sc.fee_head_id nulls last, sc.approved_at, sc.id
           limit 1
        ) c on true
       -- Old dues have no plan. What a family owes from before is not reduced again.
       where i.enrolment_id = any(${enrolmentIds}::uuid[]) and i.status <> 'cancelled' and i.fee_instalment_id is not null
    ), used as (
      select given_id, sum(concession_amount) as amount from line where not open group by given_id
    ), due as (
      select l.*, greatest(l.value - coalesce(u.amount, 0), 0) as left_over,
             sum(l.gross_amount) over (partition by l.given_id order by l.due_date, l.invoice_no, l.description, l.id) as so_far
        from line l left join used u on u.given_id = l.given_id
       where l.open
    ), worked as (
      -- No "else" for the fixed kind: least() skips nulls, so a student with
      -- no concession would be let off the whole fee.
      select id, case discount_type
                   when 'percent' then round(gross_amount * least(value, 100) / 100, 2)
                   when 'fixed' then least(left_over, so_far) - least(left_over, so_far - gross_amount)
                   else 0 end as concession
        from due
    )
    update invoice_line il set concession_amount = w.concession
      from worked w where w.id = il.id and il.concession_amount <> w.concession
  `

  // Totals are summed from the lines, so a header can never disagree with them.
  const changed = await tx<{ id: string }[]>`
    update invoice i
       set gross_amount = t.gross, concession_amount = t.concession, due_date = t.due_date
      from (select i.id, coalesce(fi.due_date, i.due_date) as due_date,
                   sum(il.gross_amount) as gross, sum(il.concession_amount) as concession
              from invoice i
              join invoice_line il on il.invoice_id = i.id
              left join fee_instalment fi on fi.id = i.fee_instalment_id
             where i.enrolment_id = any(${enrolmentIds}::uuid[]) and ${untouched(tx)}
             group by i.id, fi.due_date) t
     where t.id = i.id
       and (i.gross_amount, i.concession_amount, i.due_date) is distinct from (t.gross, t.concession, t.due_date)
    returning i.id
  `
  // A full concession leaves nothing to pay; taking it away brings the bill back.
  await refreshInvoiceStatuses(tx, { invoiceIds: changed.map((r) => r.id) })
}

export type Effect = {
  /** Bills that changed, and what they came to before and after. */
  bills: number
  before: string
  after: string
}

/** Runs `work` and says what it did to these students' bills. */
export async function measured(tx: Tx, enrolmentIds: string[], work: () => Promise<void>): Promise<Effect> {
  const [was] = await tx<{ bills: string }[]>`
    select coalesce(jsonb_object_agg(i.id, jsonb_build_array(i.net_amount, i.due_date, i.status = 'cancelled')), '{}')::text as bills
      from invoice i where i.enrolment_id = any(${enrolmentIds}::uuid[]) and i.status <> 'cancelled'
  `
  await work()
  const [now] = await tx<Effect[]>`
    select count(*)::int as bills, coalesce(sum(x.was), 0)::numeric(14,2)::text as before, coalesce(sum(x.now), 0)::numeric(14,2)::text as after
      from (select (b.value ->> 0)::numeric as was, case when i.status = 'cancelled' then 0 else i.net_amount end as now
              from jsonb_each(${was!.bills}::text::jsonb) b join invoice i on i.id = b.key::uuid
             where jsonb_build_array(i.net_amount, i.due_date, i.status = 'cancelled') <> b.value) x
  `
  return now!
}

class Rehearsed extends Error {
  constructor(readonly result: unknown) { super('rehearsed') }
}

/**
 * Does the work, or with `preview` does it and takes it all back, so what the
 * office is shown beforehand is exactly what will happen.
 */
export async function saveOrPreview<T>(request: FastifyRequest, preview: boolean, work: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await request.tx(async (tx) => {
      const result = await work(tx)
      if (preview) throw new Rehearsed(result)
      return result
    })
  } catch (error) {
    if (error instanceof Rehearsed) return error.result as T
    throw error
  }
}
