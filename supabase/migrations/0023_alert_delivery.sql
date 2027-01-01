-- 0023 · Quiet hours, WhatsApp when the app can't be reached, and who got it

-- No row means the defaults below.
create table alert_setting (
  tenant_id             uuid primary key references tenant(id) on delete cascade,
  -- Nothing that can wait is sent between these times. Both null: no quiet hours.
  quiet_from            time default '21:00',
  quiet_to              time default '07:00',
  -- WhatsApp messages cost money and share one daily allowance with sign-in
  -- codes, so they are off until BlackPrism switches them on, and capped.
  whatsapp_on           boolean not null default false,
  whatsapp_daily_limit  int not null default 100 check (whatsapp_daily_limit between 1 and 100000),
  whatsapp_kinds        text[] not null default '{absent,attendance_corrected}',
  whatsapp_language     text not null default 'en' check (whatsapp_language in ('en', 'bn', 'hi')),
  constraint alert_setting_quiet check (
    (quiet_from is null and quiet_to is null) or (quiet_from is not null and quiet_to is not null and quiet_from <> quiet_to)
  )
);
create trigger audit_alert_setting after insert or update or delete on alert_setting
  for each row execute function audit_row_change();
alter table alert_setting enable row level security;
alter table alert_setting force row level security;
create policy tenant_isolation on alert_setting
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on alert_setting to erp_app;

-- False once a parent asks the office, or replies STOP.
alter table guardian add column whatsapp_alerts boolean not null default true;

-- outcome says how it ended; whatsapp_status is Meta's own report after that.
alter table alert drop constraint alert_outcome_check;
alter table alert
  add constraint alert_outcome_check check (outcome in ('sent', 'whatsapp', 'no_device', 'expired', 'failed')),
  add column whatsapp_id     text,
  add column whatsapp_status text check (whatsapp_status in ('accepted', 'sent', 'delivered', 'read', 'failed')),
  -- In plain words, for the office.
  add column problem         text;
create unique index alert_whatsapp_idx on alert (whatsapp_id) where whatsapp_id is not null;
create index alert_recent_idx on alert (tenant_id, created_at desc);

-- `at`, or the end of the school's quiet hours if `at` falls inside them.
create function after_quiet_hours(at timestamptz) returns timestamptz
language sql stable as $$
  select case
           when q.quiet_from is null then at
           when q.quiet_from > q.quiet_to and l.clock >= q.quiet_from then (l.day + 1 + q.quiet_to) at time zone l.zone
           when q.quiet_from > q.quiet_to and l.clock < q.quiet_to then (l.day + q.quiet_to) at time zone l.zone
           when q.quiet_from < q.quiet_to and l.clock >= q.quiet_from and l.clock < q.quiet_to then (l.day + q.quiet_to) at time zone l.zone
           else at
         end
    from (
      select id, timezone as zone, (at at time zone timezone)::date as day, (at at time zone timezone)::time as clock
        from tenant where id = app_current_tenant()
    ) l
    cross join lateral (
      select s.quiet_from, s.quiet_to from alert_setting s where s.tenant_id = l.id
      union all
      select time '21:00', time '07:00' where not exists (select 1 from alert_setting s where s.tenant_id = l.id)
    ) q
$$;
