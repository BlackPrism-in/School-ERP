import type { Tx } from '../../db/client.js'

/**
 * What a bill is called: its plan, which payment of it, and the year if that
 * is over. Use together with billJoins(), on a query that has the invoice as `i`.
 */
export const billTitle = (tx: Tx) => tx`
  case when fi.name = 'Full payment' then fs.name else fs.name || ', ' || fi.name end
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
