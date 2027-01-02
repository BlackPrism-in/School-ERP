import type { Tx } from '../../db/client.js'
import { razorpayMode } from '../../lib/razorpay.js'
import { schoolProfile, type SchoolProfile } from '../school/routes.js'
import { billJoins, billTitle } from './bills.js'

export type ReceiptPaper = {
  school: SchoolProfile
  receiptNo: string
  paidOn: string
  sessionName: string
  amount: string
  method: string
  referenceNo: string | null
  /** Who took the money at the counter. Nobody did when it was paid online. */
  receivedBy: string | null
  online: boolean
  /** Paid to the gateway on top of the fee, so not part of the amount. */
  convenienceFee: string | null
  /** Made with Razorpay's test keys: the paper must not pass for a real one. */
  test: boolean
  student: { id: string; name: string; admissionNo: string; rollNo: string | null; className: string; sectionName: string; guardianName: string | null }
  lines: { title: string | null; invoiceNo: string; amount: string }[]
  /** Paid online after the bill was already settled. */
  unallocated: string | null
  cancelled: { number: string; on: string; reason: string } | null
}

/**
 * What a printed receipt says. Payments and what they were put towards never
 * change, so a copy printed next year reads the same as the first one.
 */
export async function receiptPaper(tx: Tx, which: ReturnType<Tx>): Promise<ReceiptPaper | null> {
  const [school, [row], lines] = await Promise.all([
    schoolProfile(tx),
    tx<(Omit<ReceiptPaper, 'school' | 'lines' | 'test' | 'student'> & ReceiptPaper['student'])[]>`
      select p.receipt_no as "receiptNo", to_char(p.paid_on, 'YYYY-MM-DD') as "paidOn", ses.name as "sessionName",
             p.amount::text as amount, p.method, p.reference_no as "referenceNo",
             case when op.id is null then u.display_name end as "receivedBy", op.id is not null as online,
             nullif(op.convenience_fee, 0)::text as "convenienceFee",
             nullif(p.amount - coalesce((select sum(a.amount) from payment_allocation a where a.payment_id = p.id), 0), 0)::text as unallocated,
             case when pr.id is not null then json_build_object(
               'number', pr.reversal_receipt_no, 'reason', pr.reason,
               'on', to_char(pr.reversed_at at time zone t.timezone, 'YYYY-MM-DD')) end as cancelled,
             st.id, concat_ws(' ', st.first_name, st.last_name) as name, st.admission_no as "admissionNo",
             e.roll_no as "rollNo", cl.name as "className", sec.name as "sectionName",
             (select concat_ws(' ', g.first_name, g.last_name)
                from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
               where sg.student_id = st.id
               order by sg.is_primary_contact desc, sg.created_at limit 1) as "guardianName"
        from payment p
        join tenant t on t.id = p.tenant_id
        join academic_session ses on ses.id = p.session_id
        join enrolment e on e.id = p.enrolment_id
        join student st on st.id = e.student_id
        join class_level cl on cl.id = e.class_level_id
        join section sec on sec.id = e.section_id
        left join app_user u on u.id = p.collected_by
        left join online_payment op on op.payment_id = p.id
        left join payment_reversal pr on pr.payment_id = p.id
       where ${which}
    `,
    tx<ReceiptPaper['lines']>`
      select ${billTitle(tx)} as title, i.invoice_no as "invoiceNo", a.amount::text as amount
        from payment p
        join enrolment e on e.id = p.enrolment_id
        join payment_allocation a on a.payment_id = p.id
        join invoice i on i.id = a.invoice_id
        ${billJoins(tx)}
       where ${which}
       order by i.due_date, i.invoice_no
    `,
  ])
  if (!row) return null
  const { id, name, admissionNo, rollNo, className, sectionName, guardianName, ...payment } = row
  return {
    school,
    ...payment,
    test: payment.online && razorpayMode() === 'test',
    student: { id, name, admissionNo, rollNo, className, sectionName, guardianName },
    lines: [...lines],
  }
}
