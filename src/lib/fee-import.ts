import type { Field, SheetRow } from './sheet-import'

/** What the school's own columns may be called, the likeliest first. */
export const DUES_FIELDS: Field[] = [
  { key: 'admissionNo', label: 'Admission number', example: '001', required: true, names: ['admission number', 'admission no', 'admission', 'adm no', 'admn no', 'adm number', 'gr no', 'student id', 'reg no', 'registration no', 'registration number'] },
  { key: 'name', label: 'Student’s name', example: 'Asha Roy', names: ['students name', 'student name', 'name of student', 'name of the student', 'student', 'full name', 'name', 'first name'] },
  { key: 'amount', label: 'Amount owed', example: '2500', required: true, names: ['amount owed', 'old dues', 'old due', 'previous dues', 'previous due', 'total due', 'total dues', 'amount due', 'balance due', 'due amount', 'dues', 'due', 'arrears', 'arrear', 'outstanding', 'closing balance', 'balance', 'pending', 'amount'] },
  { key: 'title', label: 'What it is for', example: 'Fees of 2025-26', names: ['what it is for', 'what for', 'particulars', 'particular', 'description', 'details', 'fee type', 'fee head', 'towards', 'for'] },
  { key: 'dueDate', label: 'Due date', example: '31/03/2026', names: ['due date', 'due on', 'last date', 'pay by', 'date'] },
]

export const PLAN_FIELDS: Field[] = [
  { key: 'className', label: 'Class', example: '6', names: ['class', 'class name', 'classes', 'grade', 'standard', 'std'] },
  { key: 'plan', label: 'Plan name', example: '', names: ['plan name', 'fee plan', 'plan', 'fee structure'] },
  { key: 'payment', label: 'Payment', example: 'April', names: ['payment', 'instalment', 'installment', 'instalment name', 'installment name', 'month', 'term', 'quarter'] },
  { key: 'dueDate', label: 'Due date', example: '10/04/2026', names: ['due date', 'due on', 'last date', 'pay by', 'date'] },
]

const FEE = 'fee:'
export const feeKey = (name: string) => `${FEE}${name}`
/** The server wants a row's fees together, by name. */
export const toPlanRow = (row: SheetRow): SheetRow => {
  const all = Object.entries(row)
  return {
    ...Object.fromEntries(all.filter(([k]) => !k.startsWith(FEE))),
    fees: Object.fromEntries(all.filter(([k]) => k.startsWith(FEE)).map(([k, v]) => [k.slice(FEE.length), String(v)])),
  }
}
