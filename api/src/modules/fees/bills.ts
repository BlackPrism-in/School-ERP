import type { Tx } from '../../db/client.js'

/** The fee type old dues are kept under. Not one a school can put in a plan. */
export const OLD_DUES = 'OLD_DUES'
/** Is this bill (`i`) an old due, brought in from the school's books? */
export const isOldDue = (tx: Tx) => tx`
  exists (select 1 from invoice_line ol join fee_head oh on oh.id = ol.fee_head_id and oh.code = ${OLD_DUES} where ol.invoice_id = i.id)
`

/**
 * What a bill is called: its plan, which payment of it, and the year if that
 * is over. An old due has no plan and says what it was for. Use together with
 * billJoins(), on a query that has the invoice as `i`.
 */
export const billTitle = (tx: Tx) => tx`
  case when fi.id is null then (select min(tl.description) from invoice_line tl where tl.invoice_id = i.id)
       when fi.name = 'Full payment' then fs.name else fs.name || ', ' || fi.name end
    || case when bill_year.is_current then '' else ' (' || bill_year.name || ')' end
`
export const billJoins = (tx: Tx) => tx`
  left join fee_instalment fi on fi.id = i.fee_instalment_id
  left join fee_structure fs on fs.id = fi.fee_structure_id
  join academic_session bill_year on bill_year.id = i.session_id
`

/** The student's place in the school now, or the last one they had. */
export const latestEnrolment = (tx: Tx, studentId: ReturnType<Tx>) => tx`
  select en.id, en.class_level_id, en.section_id
    from enrolment en join academic_session ses on ses.id = en.session_id
   where en.student_id = ${studentId}
   order by ses.is_current desc, ses.start_date desc limit 1
`

/** An online payment was collected by nobody: the parent paid it themselves. The payment is `p`, its collector `u`. */
export const collectedBy = (tx: Tx) => tx`
  case when exists (select 1 from online_payment op where op.payment_id = p.id) then 'Paid online'
       else u.display_name end`
