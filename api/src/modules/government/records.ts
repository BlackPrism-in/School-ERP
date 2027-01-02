import type { Tx } from '../../db/client.js'
import type { Person } from './fields.js'

const roll = (tx: Tx) => tx`(case when e.roll_no ~ '^[0-9]+$' then lpad(e.roll_no, 12, '0') else e.roll_no end) nulls last`
// Made up by the import when the office had only a phone number.
const named = (tx: Tx) => tx`nullif(regexp_replace(concat_ws(' ', g.first_name, g.last_name), '^Parent of .*$', ''), '')`

/** Everyone in class this year, with what the school's other records already answer. */
export async function loadPeople(tx: Tx, pick: { sectionId?: string | undefined; studentIds?: string[] } = {}, lock = false): Promise<Person[]> {
  const rows = await tx<Person[]>`
    select s.id, concat_ws(' ', s.first_name, s.last_name) as name, s.admission_no as "admissionNo", e.roll_no as "rollNo",
           e.section_id as "sectionId", cl.name as "className", sec.name as "sectionName",
           s.gender, to_char(s.date_of_birth, 'YYYY-MM-DD') as date_of_birth, to_char(s.admission_date, 'YYYY-MM-DD') as admission_date,
           s.mother_name, s.father_name, s.guardian_name, nullif(s.address_line, '') as address_line, nullif(s.city, '') as city, s.postal_code,
           s.mother_tongue, s.category, s.minority, s.below_poverty_line, s.antyodaya, s.disadvantaged,
           s.special_needs, s.impairment, s.disability_certificate, s.disability_percent, s.nationality, s.out_of_school, s.blood_group,
           s.medium, s.stream, s.rte_admission, s.pen, s.apaar_id, s.apaar_consent,
           s.before_status, s.before_class, s.before_result, s.before_percent::float8 as before_percent, s.before_days,
           f.mother as "linkedMother", f.father as "linkedFather", f.guardian as "linkedGuardian",
           f.phones[1] as mobile, f.phones[2] as "otherMobile", f.email,
           l.last_year as "lastYear"
      from enrolment e
      join academic_session now on now.id = e.session_id and now.is_current
      join student s on s.id = e.student_id and s.deleted_at is null
      join section sec on sec.id = e.section_id
      join class_level cl on cl.id = e.class_level_id
      left join lateral (
        select (array_agg(${named(tx)} order by sg.is_primary_contact desc, sg.created_at) filter (where sg.relation = 'mother'))[1] as mother,
               (array_agg(${named(tx)} order by sg.is_primary_contact desc, sg.created_at) filter (where sg.relation = 'father'))[1] as father,
               (array_agg(${named(tx)} order by sg.is_primary_contact desc, sg.created_at) filter (where sg.relation in ('guardian', 'other')))[1] as guardian,
               array_remove(array_agg(g.phone order by sg.is_primary_contact desc, sg.created_at) || array_agg(g.alt_phone order by sg.is_primary_contact desc, sg.created_at), null) as phones,
               (array_agg(g.email::text order by sg.is_primary_contact desc, sg.created_at) filter (where g.email is not null))[1] as email
          from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
         where sg.student_id = s.id
      ) f on true
      left join lateral (
        select json_build_object(
                 'className', cl2.name,
                 'result', case e2.status when 'promoted' then 1 when 'retained' then 3 end,
                 'percent', (${lastPercent(tx, tx`e2.id`)}),
                 'days', (${daysAttended(tx, tx`e2.id`)})) as last_year
          from enrolment e2
          join academic_session s2 on s2.id = e2.session_id
          join class_level cl2 on cl2.id = e2.class_level_id
         where e2.student_id = s.id and s2.start_date < now.start_date and s2.start_date >= now.start_date - interval '18 months'
         order by s2.start_date desc limit 1
      ) l on true
     where e.status = 'enrolled'
       and ${pick.sectionId ? tx`e.section_id = ${pick.sectionId}` : tx`true`}
       and ${pick.studentIds ? tx`s.id in ${tx(pick.studentIds)}` : tx`true`}
     order by cl.sort_order, cl.name, sec.name, ${roll(tx)}, s.first_name
     ${lock ? tx`for update of s` : tx``}
  `
  return rows as unknown as Person[]
}

/** The last exam published for that year, as a percentage. Not for a child who missed it. */
const lastPercent = (tx: Tx, enrolmentId: ReturnType<Tx>) => tx`
  select r.percentage::float8 from exam_result r join exam x on x.id = r.exam_id and x.status in ('published', 'locked')
   where r.enrolment_id = ${enrolmentId} and r.outcome <> 'absent' order by x.published_at desc nulls last limit 1`

/** Whole days, a half day counting as half. Nothing if no register was taken. */
const daysAttended = (tx: Tx, enrolmentId: ReturnType<Tx>) => tx`
  select floor(sum(case when a.status in ('present', 'late') then 1 when a.status = 'half_day' then 0.5 else 0 end))::int
    from attendance_record a where a.enrolment_id = ${enrolmentId} and a.period_id is null`

export type YearEnd = {
  admissionNo: string; name: string; className: string; sectionName: string; rollNo: string | null; pen: string | null
  status: string; percent: number | null; exam: string | null; days: number | null
}

/** Part 4.5 of the form: how the year ended for everyone who was in a class. */
export const loadYearEnd = (tx: Tx, sessionId: string) => tx<YearEnd[]>`
  select s.admission_no as "admissionNo", concat_ws(' ', s.first_name, s.last_name) as name, cl.name as "className", sec.name as "sectionName",
         e.roll_no as "rollNo", s.pen, e.status, x.percentage as percent, x.name as exam, (${daysAttended(tx, tx`e.id`)}) as days
    from enrolment e
    join student s on s.id = e.student_id
    join section sec on sec.id = e.section_id
    join class_level cl on cl.id = e.class_level_id
    left join lateral (
      select r.percentage::float8 as percentage, ex.name from exam_result r join exam ex on ex.id = r.exam_id and ex.status in ('published', 'locked')
       where r.enrolment_id = e.id and r.outcome <> 'absent' order by ex.published_at desc nulls last limit 1
    ) x on true
   where e.session_id = ${sessionId}
   order by cl.sort_order, cl.name, sec.name, ${roll(tx)}, s.first_name
`
