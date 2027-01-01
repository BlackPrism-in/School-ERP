-- 0024 · Lesson plans: a week's plan for one subject in one class
--
-- The teacher writes it and sends it, the principal approves it or asks for a
-- change. Teachers who share a subject in a class share its plan.

create table lesson_plan (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references tenant(id) on delete cascade,
  session_id   uuid not null references academic_session(id) on delete restrict,
  section_id   uuid not null references section(id) on delete restrict,
  subject_id   uuid not null references subject(id) on delete restrict,
  week_start   date not null check (extract(isodow from week_start) = 1),  -- a Monday
  topic        text not null check (length(topic) between 1 and 200),
  how          text not null default '' check (length(how) <= 3000),
  status       text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'returned')),
  -- Goes up each time it is sent, so nobody approves words they have not read.
  version      int not null default 0,
  written_by   uuid not null references app_user(id) on delete restrict,
  sent_at      timestamptz,
  reviewed_by  uuid references app_user(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text check (length(review_note) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (section_id, subject_id, week_start)
);
create trigger lesson_plan_set_updated_at before update on lesson_plan
  for each row execute function set_updated_at();
create trigger audit_lesson_plan after insert or update or delete on lesson_plan
  for each row execute function audit_row_change();

create index lesson_plan_week_idx on lesson_plan (tenant_id, session_id, week_start);
create index lesson_plan_waiting_idx on lesson_plan (tenant_id, week_start) where status = 'sent';

alter table lesson_plan enable row level security;
alter table lesson_plan force row level security;
create policy tenant_isolation on lesson_plan
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on lesson_plan to erp_app;
