import type { PlanStatus } from '../api/types'

export const PLAN_STATUS: Record<PlanStatus, { label: string; chip: string }> = {
  draft: { label: 'Draft', chip: '' },
  sent: { label: 'With the principal', chip: 'ui-chip--warn' },
  approved: { label: 'Approved', chip: 'ui-chip--good' },
  returned: { label: 'Please change', chip: 'ui-chip--bad' },
}
