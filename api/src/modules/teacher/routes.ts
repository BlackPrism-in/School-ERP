import type { FastifyInstance } from 'fastify'
import type { Tx } from '../../db/client.js'

export type OpenPaper = {
  examSubjectId: string
  sectionId: string
  examId: string
  examName: string
  subjectName: string
  className: string
  sectionName: string
  total: number
  left: number
}

/** Papers this person teaches that are open for marks, one row per class. */
export async function openPapersFor(tx: Tx, userId: string): Promise<OpenPaper[]> {
  const rows = await tx<(Omit<OpenPaper, 'total' | 'left'> & { total: string; left: string })[]>`
    select es.id as "examSubjectId", sec.id as "sectionId",
           ex.id as "examId", ex.name as "examName", sub.name as "subjectName",
           cl.name as "className", sec.name as "sectionName",
           count(e.id) as "total",
           count(e.id) filter (where m.id is null) as "left"
      from teaching_assignment ta
      join staff st on st.id = ta.staff_id and st.user_id = ${userId}
      join academic_session s on s.id = ta.session_id and s.is_current
      join section sec on sec.id = ta.section_id and sec.deleted_at is null
      join class_level cl on cl.id = sec.class_level_id
      join exam ex on ex.class_level_id = sec.class_level_id
                  and ex.session_id = ta.session_id and ex.status = 'mark_entry'
      join exam_subject es on es.exam_id = ex.id and es.subject_id = ta.subject_id
      join subject sub on sub.id = es.subject_id
      join enrolment e on e.section_id = sec.id and e.status = 'enrolled'
      join student stu on stu.id = e.student_id and stu.deleted_at is null
      left join mark m on m.enrolment_id = e.id and m.exam_subject_id = es.id
     group by es.id, sec.id, ex.id, sub.name, cl.name, cl.sort_order, sec.name
     order by cl.sort_order, sec.name, sub.name, ex.name
  `
  return rows.map((r) => ({ ...r, total: Number(r.total), left: Number(r.left) }))
}

export async function teacherRoutes(app: FastifyInstance) {
  /** GET /teacher/papers — finished ones stay listed until the exam closes, so a slip can be fixed. */
  app.get('/teacher/papers', async (request) => {
    const { user } = request.require('exam.mark')
    return request.tx(async (tx) => ({ data: await openPapersFor(tx, user.userId) }))
  })
}
