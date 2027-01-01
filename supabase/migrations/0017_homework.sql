-- 0017 · Homework
--
-- A teacher sets homework for one subject in one class; each family marks it
-- seen. Seen is kept per enrolment, not per user: two parents of one child are
-- one family, and a parent of siblings answers for each child separately.

insert into permission (key, module, description) values
  ('homework.write', 'homework', 'Set homework for a class')
on conflict (key) do nothing;

create table homework (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id) on delete cascade,
  session_id  uuid not null references academic_session(id) on delete restrict,
  section_id  uuid not null references section(id) on delete restrict,
  subject_id  uuid not null references subject(id) on delete restrict,
  title       text not null check (length(title) between 1 and 200),
  body        text not null default '' check (length(body) <= 5000),
  due_date    date not null,
  created_by  uuid not null references app_user(id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create trigger homework_set_updated_at before update on homework
  for each row execute function set_updated_at();
create trigger audit_homework
  after insert or update or delete on homework
  for each row execute function audit_row_change();

create index homework_section_idx on homework (tenant_id, section_id, due_date desc)
  where deleted_at is null;

create table homework_seen (
  homework_id   uuid not null references homework(id) on delete cascade,
  enrolment_id  uuid not null references enrolment(id) on delete cascade,
  tenant_id     uuid not null references tenant(id) on delete cascade,
  seen_by       uuid not null references app_user(id) on delete cascade,
  seen_at       timestamptz not null default now(),
  primary key (homework_id, enrolment_id)
);
create index homework_seen_enrolment_idx on homework_seen (enrolment_id);

alter table homework enable row level security;
alter table homework force row level security;
create policy tenant_isolation on homework
  using (tenant_id = app_current_tenant())
  with check (tenant_id = app_current_tenant());

alter table homework_seen enable row level security;
alter table homework_seen force row level security;
create policy tenant_isolation on homework_seen
  using (tenant_id = app_current_tenant())
  with check (tenant_id = app_current_tenant());

grant select, insert, update, delete on homework, homework_seen to erp_app;

-- The grant matrix from 0011 with homework.write for the office and teachers.
create or replace function seed_system_roles(p_tenant_id uuid) returns void
language plpgsql as $$
declare
  r record;
  v_role_id uuid;
  grants jsonb := jsonb_build_object(
    'superadmin', jsonb_build_array('*'),

    'admin', jsonb_build_array(
      'student.read','student.write','student.delete','student.import',
      'staff.read','staff.write','enrolment.manage',
      'attendance.read','attendance.mark','attendance.correct',
      -- fee.reverse belongs here: an admin can already zero a bill with
      -- fee.concession, so withholding reversal would be an incoherent
      -- boundary that just leaves bounced cheques waiting for the principal.
      -- Reversal is safe by construction — the original receipt is immutable,
      -- a written reason is required, and the whole act is audited.
      'fee.read','fee.configure','fee.collect','fee.concession','fee.reverse',
      'exam.read','exam.configure','exam.mark','exam.moderate','exam.publish',
      'notice.read','notice.write','homework.write','report.read',
      'user.manage','settings.manage'
    ),

    'accountant', jsonb_build_array(
      'student.read','fee.read','fee.configure','fee.collect',
      'fee.concession','report.read','notice.read'
    ),

    -- Teachers are additionally scoped in the API to their own sections:
    -- these permissions say WHAT, teaching_assignment says WHOSE.
    'teacher', jsonb_build_array(
      'student.read','attendance.read','attendance.mark',
      'exam.read','exam.mark','notice.read','notice.write',
      'homework.write','report.read'
    ),

    -- student.read here means "read a student record", scoped by
    -- resolve_access_scope to their own enrolment only. Without it a pupil
    -- cannot load their own profile page.
    'student', jsonb_build_array(
      'student.read','attendance.read','fee.read','exam.read','notice.read'
    ),

    'guardian', jsonb_build_array(
      'student.read','attendance.read','fee.read','exam.read','notice.read'
    )
  );
  names jsonb := jsonb_build_object(
    'superadmin','Super Admin', 'admin','Administrator', 'accountant','Accountant',
    'teacher','Teacher', 'student','Student', 'guardian','Guardian'
  );
begin
  for r in select key, value from jsonb_each(grants) loop
    insert into role (tenant_id, key, name, is_system)
    values (p_tenant_id, r.key, names ->> r.key, true)
    on conflict (tenant_id, key) do update set name = excluded.name
    returning id into v_role_id;

    delete from role_permission where role_id = v_role_id;

    if r.value ? '*' then
      insert into role_permission (role_id, permission_key)
      select v_role_id, key from permission;
    else
      insert into role_permission (role_id, permission_key)
      select v_role_id, jsonb_array_elements_text(r.value);
    end if;
  end loop;
end $$;

comment on function seed_system_roles is
  'Idempotent. Call after adding a permission so every tenant picks up the new grant matrix.';

-- Apply to any tenants that already exist.
do $$
declare t uuid;
begin
  for t in select id from tenant loop
    perform seed_system_roles(t);
  end loop;
end $$;
