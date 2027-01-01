-- 0018 · Timetable and cover, online fee payment, phone alerts, attachments

-- ------------------------------------------------------------- timetable

create table timetable_entry (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id) on delete cascade,
  session_id  uuid not null references academic_session(id) on delete cascade,
  section_id  uuid not null references section(id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),  -- ISO: 1 = Monday
  period_id   uuid not null references period(id) on delete restrict,
  subject_id  uuid not null references subject(id) on delete restrict,
  staff_id    uuid references staff(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (section_id, weekday, period_id)
);
-- One teacher cannot be in two rooms.
create unique index timetable_staff_once on timetable_entry (session_id, staff_id, weekday, period_id)
  where staff_id is not null;
create trigger audit_timetable_entry after insert or update or delete on timetable_entry
  for each row execute function audit_row_change();

-- Who takes a period on one date when its teacher is away.
create table substitution (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references tenant(id) on delete cascade,
  timetable_entry_id  uuid not null references timetable_entry(id) on delete cascade,
  date                date not null,
  staff_id            uuid not null references staff(id) on delete cascade,
  created_by          uuid not null references app_user(id) on delete restrict,
  created_at          timestamptz not null default now(),
  unique (timetable_entry_id, date)
);
create index substitution_staff_idx on substitution (staff_id, date);
create trigger audit_substitution after insert or update or delete on substitution
  for each row execute function audit_row_change();

-- -------------------------------------------------------- online payment

-- Set by BlackPrism, not the school: a wrong account id sends fees elsewhere.
create table online_payment_setting (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null unique references tenant(id) on delete cascade,
  enabled            boolean not null default false,
  linked_account_id  text check (linked_account_id ~ '^acc_[A-Za-z0-9]+$'),
  convenience_fee    numeric(12,2) not null default 0 check (convenience_fee between 0 and 500),
  updated_at         timestamptz not null default now()
);
create trigger online_payment_setting_updated_at before update on online_payment_setting
  for each row execute function set_updated_at();
create trigger audit_online_payment_setting after insert or update or delete on online_payment_setting
  for each row execute function audit_row_change();

-- One row per gateway order. Becomes exactly one receipt, or none.
create table online_payment (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references tenant(id) on delete cascade,
  session_id          uuid not null references academic_session(id) on delete restrict,
  enrolment_id        uuid not null references enrolment(id) on delete restrict,
  started_by          uuid not null references app_user(id) on delete restrict,
  invoice_ids         uuid[] not null check (cardinality(invoice_ids) > 0),
  amount              numeric(12,2) not null check (amount > 0),
  convenience_fee     numeric(12,2) not null default 0 check (convenience_fee >= 0),
  gateway_order_id    text not null unique,
  gateway_payment_id  text unique,
  status              text not null default 'created' check (status in ('created', 'paid')),
  last_error          text,
  -- The office must look: paid twice, or the wrong amount.
  needs_review        boolean not null default false,
  payment_id          uuid unique references payment(id) on delete restrict,
  -- Money that arrived with nothing left to pay (the office took cash
  -- meanwhile). The office refunds it in Razorpay.
  unallocated_amount  numeric(12,2) not null default 0 check (unallocated_amount >= 0),
  created_at          timestamptz not null default now(),
  paid_at             timestamptz,
  constraint online_payment_receipt check (
    (status = 'paid') = (payment_id is not null and gateway_payment_id is not null and paid_at is not null)
  )
);
create index online_payment_enrolment_idx on online_payment (enrolment_id, created_at desc);
create index online_payment_recent_idx on online_payment (tenant_id, created_at desc);
create trigger audit_online_payment after insert or update or delete on online_payment
  for each row execute function audit_row_change();

-- ---------------------------------------------------------- phone alerts

-- Tied to the sign-in, so signing out (or being signed out) stops alerts.
create table device (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id) on delete cascade,
  user_id     uuid not null references app_user(id) on delete cascade,
  session_id  text not null references user_session(id) on delete cascade,
  token       text not null unique check (length(token) between 10 and 4096),
  platform    text not null check (platform in ('android', 'ios')),
  locale      text not null default 'en' check (locale in ('en', 'bn', 'hi', 'ne')),
  updated_at  timestamptz not null default now()
);
create index device_user_idx on device (user_id);

-- Written in the same transaction as the event, sent afterwards, so a crash
-- or a sleeping server delays an alert instead of losing it.
create table alert (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenant(id) on delete cascade,
  user_id       uuid not null references app_user(id) on delete cascade,
  kind          text not null,
  params        jsonb not null default '{}',
  dedupe_key    text not null,
  attempts      smallint not null default 0,
  send_after    timestamptz not null default now(),
  -- null while waiting; then sent, no_device, expired or failed
  outcome       text check (outcome in ('sent', 'no_device', 'expired', 'failed')),
  created_at    timestamptz not null default now(),
  finished_at   timestamptz,
  unique (user_id, dedupe_key)
);
create index alert_waiting_idx on alert (send_after) where outcome is null;

-- ----------------------------------------------------------- attachments

-- The file itself, kept in the database so it is private, backed up and
-- deleted with everything else. Moves to object storage if a school outgrows it.
create table document_blob (
  document_id  uuid primary key references document(id) on delete cascade,
  tenant_id    uuid not null references tenant(id) on delete cascade,
  content      bytea not null check (octet_length(content) between 1 and 4194304)
);

-- A phone hands a file to its own viewer, which has no session. Five minutes, one file.
create table document_link (
  token_hash   text primary key,
  tenant_id    uuid not null references tenant(id) on delete cascade,
  document_id  uuid not null references document(id) on delete cascade,
  expires_at   timestamptz not null
);

-- ------------------------------------------------------------- isolation

do $$
declare t text;
begin
  foreach t in array array['timetable_entry','substitution','online_payment_setting','online_payment',
                           'device','alert','document_blob','document_link'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant())', t);
    execute format('grant select, insert, update, delete on %I to erp_app', t);
  end loop;
end $$;
