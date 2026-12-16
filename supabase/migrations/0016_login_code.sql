-- One-time sign-in codes sent on WhatsApp.
--
-- Read during authentication, before a user (and so a session) exists, the
-- same as user_session. Every row is scoped to a tenant, and the API always
-- opens the transaction with that tenant set, so the usual isolation policy
-- applies.
--
-- Only a hash of the code is stored. A code lives five minutes, allows five
-- guesses, and is spent on first success.

create table login_code (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenant(id) on delete cascade,
  phone         text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash     text not null,
  expires_at    timestamptz not null,
  attempts      smallint not null default 0,
  consumed_at   timestamptz,
  created_at    timestamptz not null default now(),
  ip            inet
);

create index login_code_lookup_idx on login_code (tenant_id, phone, created_at desc);

alter table login_code enable row level security;
alter table login_code force row level security;
create policy tenant_isolation on login_code
  using (tenant_id = app_current_tenant())
  with check (tenant_id = app_current_tenant());

grant select, insert, update, delete on login_code to erp_app;

comment on table login_code is
  'WhatsApp sign-in codes. Hash only; 5 minutes; 5 attempts; single use.';
