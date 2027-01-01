import type { Tx } from '../../db/client.js'
import { conflict, notFound } from '../../lib/errors.js'

/**
 * What a printed report card or admit card needs, for a class or one student.
 *
 * The page itself is laid out and printed by the browser: it already has the
 * Bengali and Hindi fonts, and the server would otherwise draw sixty pages for
 * every class.
 */
export type CardKind = 'report' | 'admit'

/** The exam's own grading scale, or the school's usual one. */
export const scaleOf = (tx: Tx, examId: string) => tx`coalesce(
  (select grading_scheme_id from exam where id = ${examId}),
  (select id from grading_scheme where is_default limit 1))`

/** The highest grade whose starting mark this percentage reaches. */
export const gradeFor = (tx: Tx, examId: string, percent: ReturnType<Tx>) => tx`(
  select gb.grade from grade_band gb
   where gb.grading_scheme_id = ${scaleOf(tx, examId)} and gb.min_percent <= ${percent}
   order by gb.min_percent desc limit 1)`

const num = (v: string | null) => (v === null ? null : Number(v))

/** `visible` limits the enrolments, aliased `e`, to those the asker may see. */
export async function examCards(tx: Tx, examId: string, kind: CardKind, visible: ReturnType<Tx>, options: { rank: boolean }) {
  const report = kind === 'report'
  const [[exam], papers, scale, students, marks, results, days] = await Promise.all([
    tx<{ id: string; name: string; status: string; className: string; sessionName: string; publishedOn: string | null; schoolName: string; address: string | null; phone: string | null }[]>`
      select ex.id, ex.name, ex.status, cl.name as "className", ses.name as "sessionName",
             to_char(ex.published_at at time zone t.timezone, 'YYYY-MM-DD') as "publishedOn",
             t.name as "schoolName", b.address, b.phone
        from exam ex
        join class_level cl on cl.id = ex.class_level_id
        join academic_session ses on ses.id = ex.session_id
        join tenant t on t.id = ex.tenant_id
        left join branch b on b.tenant_id = t.id and b.is_primary and b.deleted_at is null
       where ex.id = ${examId}
    `,
    tx<{ id: string; name: string; date: string | null; startTime: string | null; durationMin: number | null; theoryMax: string; practicalMax: string; objectiveMax: string; totalMax: string; passMarks: string }[]>`
      select es.id, sub.name, to_char(es.exam_date, 'YYYY-MM-DD') as date,
             to_char(es.start_time, 'HH24:MI') as "startTime", es.duration_min as "durationMin",
             es.theory_max as "theoryMax", es.practical_max as "practicalMax", es.objective_max as "objectiveMax",
             es.total_max as "totalMax", es.pass_marks as "passMarks"
        from exam_subject es join subject sub on sub.id = es.subject_id
       where es.exam_id = ${examId}
       order by ${report ? tx`sub.name` : tx`es.exam_date nulls last, es.start_time nulls last, sub.name`}
    `,
    tx<{ grade: string; from: string }[]>`
      select grade, min_percent as "from" from grade_band
       where grading_scheme_id = ${scaleOf(tx, examId)} order by min_percent desc
    `,
    // Report cards go to everyone with a result, even if they left since.
    tx<{ enrolmentId: string; name: string; rollNo: string | null; admissionNo: string; dateOfBirth: string | null; sectionName: string; classTeacher: string | null; guardianName: string | null }[]>`
      select e.id as "enrolmentId", concat_ws(' ', st.first_name, st.last_name) as name,
             e.roll_no as "rollNo", st.admission_no as "admissionNo",
             to_char(st.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth", sec.name as "sectionName",
             nullif(concat_ws(' ', ct.first_name, ct.last_name), '') as "classTeacher",
             (select concat_ws(' ', g.first_name, g.last_name)
                from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
               where sg.student_id = st.id
               order by sg.is_primary_contact desc, sg.created_at limit 1) as "guardianName"
        from enrolment e
        join exam ex on ex.id = ${examId} and ex.class_level_id = e.class_level_id and ex.session_id = e.session_id
        join student st on st.id = e.student_id and st.deleted_at is null
        join section sec on sec.id = e.section_id
        left join staff ct on ct.id = sec.class_teacher_id
       where ${visible}
         and ${report ? tx`exists (select 1 from exam_result r where r.exam_id = ex.id and r.enrolment_id = e.id)` : tx`e.status = 'enrolled'`}
       order by sec.name, (case when e.roll_no ~ '^[0-9]+$' then lpad(e.roll_no, 12, '0') else e.roll_no end) nulls last, st.first_name
    `,
    report
      ? tx<{ enrolmentId: string; paperId: string; theory: string | null; practical: string | null; objective: string | null; total: string; absent: boolean; grade: string | null }[]>`
          select m.enrolment_id as "enrolmentId", m.exam_subject_id as "paperId", m.theory_marks as theory,
                 m.practical_marks as practical, m.objective_marks as objective, m.total_marks as total,
                 m.is_absent as absent,
                 case when not m.is_absent then coalesce(m.grade, ${gradeFor(tx, examId, tx`m.total_marks * 100 / es.total_max`)}) end as grade
            from mark m
            join exam_subject es on es.id = m.exam_subject_id and es.exam_id = ${examId}
            join enrolment e on e.id = m.enrolment_id
           where ${visible}
        `
      : [],
    report
      ? tx<{ enrolmentId: string; obtained: string; maxMarks: string; percentage: string; grade: string | null; rank: number | null; outcome: string }[]>`
          select r.enrolment_id as "enrolmentId", r.obtained_marks as obtained, r.max_marks as "maxMarks",
                 r.percentage, r.grade, r.rank_in_class as rank, r.outcome
            from exam_result r join enrolment e on e.id = r.enrolment_id
           where r.exam_id = ${examId} and ${visible}
        `
      : [],
    // Up to the day results came out, so a reprint says the same. Half days,
    // leave and excused absence count as they do in the attendance report.
    report
      ? tx<{ enrolmentId: string; attended: string; days: string }[]>`
          select ar.enrolment_id as "enrolmentId",
                 sum(case when ar.status in ('present', 'late') then 1 when ar.status = 'half_day' then 0.5 else 0 end) as attended,
                 count(*) filter (where ar.status not in ('leave', 'excused')) as days
            from attendance_record ar
            join enrolment e on e.id = ar.enrolment_id
            join exam ex on ex.id = ${examId}
            join tenant t on t.id = ex.tenant_id
           where ${visible} and ar.period_id is null and ar.session_id = ex.session_id
             and ar.date <= (ex.published_at at time zone t.timezone)::date
           group by ar.enrolment_id
        `
      : [],
  ])

  if (!exam) throw notFound('No such exam.')
  if (report && !['published', 'locked'].includes(exam.status)) {
    throw conflict('Report cards are ready once the results are published.', 'not_published')
  }
  if (!report && exam.status === 'draft') {
    throw conflict('Admit cards are ready once the exam is scheduled.', 'not_scheduled')
  }

  const { schoolName, address, phone, sessionName, ...rest } = exam
  return {
    school: { name: schoolName, address, phone },
    sessionName,
    exam: rest,
    papers: papers.map((p) => ({
      ...p,
      theoryMax: Number(p.theoryMax), practicalMax: Number(p.practicalMax), objectiveMax: Number(p.objectiveMax),
      totalMax: Number(p.totalMax), passMarks: Number(p.passMarks),
    })),
    scale: scale.map((s) => ({ grade: s.grade, from: Number(s.from) })),
    students: students.map((s) => {
      if (!report) return s
      const r = results.find((x) => x.enrolmentId === s.enrolmentId)!
      const sat = r.outcome !== 'absent'
      const a = days.find((x) => x.enrolmentId === s.enrolmentId)
      return {
        ...s,
        marks: marks.filter((m) => m.enrolmentId === s.enrolmentId).map((m) => ({
          paperId: m.paperId, absent: m.absent, grade: m.grade,
          theory: num(m.theory), practical: num(m.practical), objective: num(m.objective), total: Number(m.total),
        })),
        result: {
          obtained: Number(r.obtained), maxMarks: Number(r.maxMarks), outcome: r.outcome,
          percentage: sat ? Number(r.percentage) : null, grade: sat ? r.grade : null,
          rank: sat && options.rank ? r.rank : null,
        },
        attendance: a && Number(a.days) > 0 ? { attended: Number(a.attended), days: Number(a.days) } : null,
      }
    }),
  }
}
