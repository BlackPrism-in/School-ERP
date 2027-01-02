import type { Tx } from '../../db/client.js'
import { REFERS, type Data, type Names } from './words.js'

/** Turns the ids inside history rows into names, one query for each kind in use. */
export async function loadNames(tx: Tx, rows: (Data | null)[], extra: Record<string, string[]> = {}): Promise<Names> {
  const wanted = new Map<string, Set<string>>(Object.entries(extra).map(([kind, ids]) => [kind, new Set(ids)]))
  for (const row of rows) {
    for (const [column, value] of Object.entries(row ?? {})) {
      const kind = REFERS[column]
      if (!kind || typeof value !== 'string') continue
      if (!wanted.has(kind)) wanted.set(kind, new Set())
      wanted.get(kind)!.add(value)
    }
  }
  const person = (t: string) => tx`trim(${tx(t)}.first_name || ' ' || coalesce(${tx(t)}.last_name, ''))`
  const place = tx`trim(cl.name || ' ' || coalesce(sec.name, ''))`
  const find: Record<string, (ids: string[]) => Promise<{ id: string; name: string | null }[]>> = {
    student: (ids) => tx`select st.id, ${person('st')} as name from student st where st.id = any(${ids}::uuid[])`,
    enrolment: (ids) => tx`
      select e.id, ${person('st')} || ', ' || ${place} as name from enrolment e join student st on st.id = e.student_id
        join class_level cl on cl.id = e.class_level_id left join section sec on sec.id = e.section_id where e.id = any(${ids}::uuid[])`,
    staff: (ids) => tx`select sf.id, ${person('sf')} as name from staff sf where sf.id = any(${ids}::uuid[])`,
    guardian: (ids) => tx`select g.id, ${person('g')} as name from guardian g where g.id = any(${ids}::uuid[])`,
    user: (ids) => tx`select id, display_name as name from app_user where id = any(${ids}::uuid[])`,
    section: (ids) => tx`select sec.id, ${place} as name from section sec join class_level cl on cl.id = sec.class_level_id where sec.id = any(${ids}::uuid[])`,
    class_level: (ids) => tx`select id, name from class_level where id = any(${ids}::uuid[])`,
    subject: (ids) => tx`select id, name from subject where id = any(${ids}::uuid[])`,
    exam: (ids) => tx`select id, name from exam where id = any(${ids}::uuid[])`,
    exam_subject: (ids) => tx`
      select es.id, s.name || ', ' || x.name as name from exam_subject es join subject s on s.id = es.subject_id join exam x on x.id = es.exam_id where es.id = any(${ids}::uuid[])`,
    exam_term: (ids) => tx`select id, name from exam_term where id = any(${ids}::uuid[])`,
    grading_scheme: (ids) => tx`select id, name from grading_scheme where id = any(${ids}::uuid[])`,
    invoice: (ids) => tx`
      select i.id, ${person('st')} || ', ' || i.invoice_no as name from invoice i join enrolment e on e.id = i.enrolment_id join student st on st.id = e.student_id where i.id = any(${ids}::uuid[])`,
    payment: (ids) => tx`
      select p.id, ${person('st')} || ', ' || p.receipt_no as name from payment p join enrolment e on e.id = p.enrolment_id join student st on st.id = e.student_id where p.id = any(${ids}::uuid[])`,
    fee_head: (ids) => tx`select id, name from fee_head where id = any(${ids}::uuid[])`,
    fee_structure: (ids) => tx`select id, name from fee_structure where id = any(${ids}::uuid[])`,
    fee_instalment: (ids) => tx`select id, name from fee_instalment where id = any(${ids}::uuid[])`,
    concession: (ids) => tx`select id, name from concession where id = any(${ids}::uuid[])`,
    role: (ids) => tx`select id, case key when 'admin' then 'Principal' when 'guardian' then 'Parent' else name end as name from role where id = any(${ids}::uuid[])`,
    period: (ids) => tx`select id, name from period where id = any(${ids}::uuid[])`,
    notice: (ids) => tx`select id, title as name from notice where id = any(${ids}::uuid[])`,
    timetable_entry: (ids) => tx`
      select te.id, concat_ws(', ', ${place}, s.name) as name from timetable_entry te join section sec on sec.id = te.section_id
        join class_level cl on cl.id = sec.class_level_id left join subject s on s.id = te.subject_id where te.id = any(${ids}::uuid[])`,
    attendance_record: (ids) => tx`
      select ar.id, ${person('st')} || ', ' || to_char(ar.date, 'FMDD Mon YYYY') as name from attendance_record ar
        join enrolment e on e.id = ar.enrolment_id join student st on st.id = e.student_id where ar.id = any(${ids}::uuid[])`,
  }
  const names: Names = new Map()
  for (const [kind, ids] of wanted) {
    const uuids = [...ids].filter((id) => /^[0-9a-f-]{36}$/.test(id))
    if (!uuids.length || !find[kind]) continue
    for (const row of await find[kind](uuids)) if (row.name) names.set(row.id, row.name)
  }
  return names
}
