import { toRows, type Columns, type Field, type SheetRow } from './sheet-import'
import type { Line } from './xlsx'

/** What the school's own columns may be called, the likeliest first. */
export const FIELDS: Field[] = [
  { key: 'admissionNo', label: 'Admission number', example: '001', required: true, names: ['admission number', 'admission no', 'admission', 'adm no', 'admn no', 'adm number', 'gr no', 'student id', 'reg no', 'registration no', 'registration number'] },
  { key: 'firstName', label: 'First name', example: 'Asha', required: true, names: ['first name', 'given name', 'student name', 'students name', 'name of student', 'name of the student', 'student', 'full name', 'name'] },
  { key: 'lastName', label: 'Last name', example: 'Roy', names: ['last name', 'surname', 'family name', 'title'] },
  { key: 'dateOfBirth', label: 'Date of birth', example: '15/07/2014', names: ['date of birth', 'dob', 'birth date', 'd o b'] },
  { key: 'gender', label: 'Boy or girl', example: 'Girl', names: ['boy or girl', 'gender', 'sex'] },
  { key: 'className', label: 'Class', example: '6', names: ['class', 'class name', 'grade', 'standard', 'std', 'class and section', 'class section'] },
  { key: 'sectionName', label: 'Section', example: 'A', names: ['section', 'section name', 'sec', 'division', 'div'] },
  { key: 'rollNo', label: 'Roll number', example: '12', names: ['roll number', 'roll no', 'roll', 'class roll', 'class roll no'] },
  { key: 'guardianName', label: 'Parent’s name', example: 'Ravi Roy', names: ['parents name', 'parent name', 'guardian name', 'guardians name', 'fathers name', 'father name', 'father', 'mothers name', 'mother name', 'mother', 'parent', 'guardian'] },
  { key: 'guardianPhone', label: 'Parent’s mobile', example: '98XXXXXXXX', names: ['parents mobile', 'parent mobile', 'guardian phone', 'parent phone', 'guardian mobile', 'fathers mobile', 'father mobile', 'fathers phone', 'whatsapp number', 'whatsapp no', 'whatsapp', 'mobile number', 'mobile no', 'mobile', 'phone number', 'phone no', 'phone', 'contact number', 'contact no', 'contact', 'mothers mobile', 'mother mobile'] },
  { key: 'guardianRelation', label: 'Father, mother or other', example: 'Father', names: ['father mother or other', 'guardian relation', 'relation', 'relationship'] },
]

export function toStudents(lines: Line[], headerAt: number, columns: Columns): SheetRow[] {
  const head = (lines[headerAt]?.cells[columns.guardianName ?? -1] ?? '').trim().toLowerCase()
  const relation = head.startsWith('father') ? 'father' : head.startsWith('mother') ? 'mother' : undefined
  return toRows(lines, headerAt, columns).map((row) =>
    (relation && row.guardianName && !row.guardianRelation ? { ...row, guardianRelation: relation } : row))
}
