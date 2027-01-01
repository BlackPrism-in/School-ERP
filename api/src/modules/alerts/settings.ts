import type { Tx } from '../../db/client.js'
import type { WhatsAppLanguage } from './whatsapp-messages.js'

export type AlertSetting = {
  school: string
  quietFrom: string | null
  quietTo: string | null
  whatsappOn: boolean
  whatsappDailyLimit: number
  /** Sent in the last 24 hours, which is how Meta counts a day. */
  whatsappUsed: number
  whatsappKinds: string[]
  whatsappLanguage: WhatsAppLanguage
}

/** The school's choices, or the defaults of migration 0023 until it makes any. */
export async function loadAlertSetting(tx: Tx): Promise<AlertSetting> {
  const [row] = await tx<AlertSetting[]>`
    select t.name as school,
           case when s.tenant_id is null then '21:00' else to_char(s.quiet_from, 'HH24:MI') end as "quietFrom",
           case when s.tenant_id is null then '07:00' else to_char(s.quiet_to, 'HH24:MI') end as "quietTo",
           coalesce(s.whatsapp_on, false) as "whatsappOn",
           coalesce(s.whatsapp_daily_limit, 100) as "whatsappDailyLimit",
           coalesce(s.whatsapp_kinds, '{absent,attendance_corrected}') as "whatsappKinds",
           coalesce(s.whatsapp_language, 'en') as "whatsappLanguage",
           (select count(*) from alert a
             where a.whatsapp_status is not null and a.created_at > now() - interval '3 days'
               and a.finished_at > now() - interval '24 hours')::int as "whatsappUsed"
      from tenant t left join alert_setting s on s.tenant_id = t.id
     where t.id = app_current_tenant()
  `
  return row!
}
