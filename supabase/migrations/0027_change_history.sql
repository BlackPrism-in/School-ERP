-- 0027 · Who changed what, for the principal to read
--
-- The history has been kept since 0009. This lets the principal see it, fills
-- the gaps in what is kept, and makes one child's history quick to find.

-- 1. The principal may read it. The grant matrix from 0017, with audit.read.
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
      'audit.read','user.manage','settings.manage'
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

-- Only the new grant: the rest of each school's roles stay as they are.
insert into role_permission (role_id, permission_key)
select id, 'audit.read' from role where key = 'admin' on conflict do nothing;

-- 2. Changes nobody could trace until now. A parent's number is also their
--    sign-in, and a fee plan or a paper's full marks decides many children's
--    bills and results.
do $$
declare t text;
begin
  foreach t in array array[
    'guardian', 'student_guardian', 'branch', 'fee_head', 'fee_structure',
    'fee_instalment', 'fee_structure_item', 'fee_assignment', 'concession', 'payment_reversal',
    'exam_term', 'exam_subject', 'class_subject', 'grading_scheme', 'grade_band',
    'period', 'notice', 'notice_audience'
  ] loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row_change()',
                   'audit_' || t, t);
  end loop;
end $$;

-- 3. Whose record an entry is about. Real columns, because the walls between
--    schools stop Postgres from using an index on a value inside the JSON.
--    Entries already written are not changed by this, only labelled.
alter table audit_log
  add column about_student   text generated always as (
    case when entity_type = 'student' then entity_id else coalesce(after_data, before_data) ->> 'student_id' end) stored,
  add column about_enrolment text generated always as (coalesce(after_data, before_data) ->> 'enrolment_id') stored;

create index audit_log_student_idx   on audit_log (tenant_id, about_student, created_at desc)   where about_student is not null;
create index audit_log_enrolment_idx on audit_log (tenant_id, about_enrolment, created_at desc) where about_enrolment is not null;
