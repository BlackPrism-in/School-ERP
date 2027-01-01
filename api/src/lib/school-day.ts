import type { Tx } from '../db/client.js'

/** "Today" is the school's calendar day, not the server's (UTC) day. */
export async function schoolToday(tx: Tx): Promise<string> {
  const [row] = await tx<{ today: string }[]>`
    select to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as today
      from tenant where id = app_current_tenant()
  `
  return row!.today
}
