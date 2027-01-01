import type { Tx } from '../db/client.js'

/**
 * "Today" is the school's calendar day, not the server's (UTC) day: until
 * 5:30 in the morning in India, UTC is still on yesterday.
 */
export const schoolDate = (tx: Tx) =>
  tx`(select (now() at time zone timezone)::date from tenant where id = app_current_tenant())`

export async function schoolToday(tx: Tx): Promise<string> {
  const [row] = await tx<{ today: string }[]>`select to_char(${schoolDate(tx)}, 'YYYY-MM-DD') as today`
  return row!.today
}
