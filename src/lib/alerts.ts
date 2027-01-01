import type { AlertState } from '../api/types'

/** What each alert is called in the office. */
export const ALERT_KIND: Record<string, string> = {
  absent: 'Absent today',
  attendance_corrected: 'Absence corrected',
  fee_due: 'New fee',
  fee_reminder: 'Fee reminder',
  fee_received: 'Payment received',
  results: 'Exam results',
  notice: 'Notice',
  homework: 'Homework',
  leave_requested: 'Leave asked for',
  leave_approved: 'Leave approved',
  leave_rejected: 'Leave not approved',
  cover: 'Cover lesson',
  plans_sent: 'Lesson plans sent',
  plan_returned: 'Lesson plan to change',
}

/** "Sent to their phone" is as far as Google tells us; "Seen" is certain. */
export const ALERT_STATE: Record<AlertState, { label: string; chip: string }> = {
  opened: { label: 'Seen', chip: 'ui-chip--good' },
  app: { label: 'Sent to their phone', chip: 'ui-chip--good' },
  whatsapp: { label: 'Arrived on WhatsApp', chip: 'ui-chip--good' },
  whatsapp_sent: { label: 'Sent on WhatsApp', chip: '' },
  waiting: { label: 'Waiting to go', chip: 'ui-chip--warn' },
  no_phone: { label: 'No app on their phone', chip: 'ui-chip--bad' },
  failed: { label: 'Did not arrive', chip: 'ui-chip--bad' },
}
