-- 0025 · Transfer and bonafide certificates, and what their heading needs
--
-- A certificate keeps the words it was issued with. A mistake is cancelled
-- with a reason and a new one is issued; nothing is edited or removed, so the
-- register always agrees with the paper a family is holding.

alter table branch
  add column board          text check (length(board) <= 80),
  add column affiliation_no text check (length(affiliation_no) <= 40),
  add column udise_code     text check (udise_code ~ '^[0-9]{11}$');

create table certificate (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenant(id) on delete cascade,
  student_id      uuid not null references student(id) on delete restrict,
  enrolment_id    uuid not null references enrolment(id) on delete restrict,
  kind            text not null check (kind in ('transfer', 'bonafide')),
  certificate_no  text not null,
  issued_on       date not null,
  issued_by       uuid not null references app_user(id) on delete restrict,
  details         jsonb not null,  -- exactly what is printed
  cancelled_at    timestamptz,
  cancelled_by    uuid references app_user(id) on delete restrict,
  cancel_reason   text check (length(cancel_reason) between 3 and 300),
  created_at      timestamptz not null default now(),
  unique (tenant_id, certificate_no),
  check ((cancelled_at is null) = (cancelled_by is null) and (cancelled_at is null) = (cancel_reason is null))
);
-- A child leaves once.
create unique index certificate_one_transfer on certificate (student_id) where kind = 'transfer' and cancelled_at is null;
create index certificate_register_idx on certificate (tenant_id, created_at desc);
create index certificate_student_idx on certificate (student_id);

create or replace function block_certificate_mutation() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Certificate % cannot be deleted. Cancel it instead.', old.certificate_no using errcode = 'restrict_violation';
  end if;
  if old.cancelled_at is not null
     or row(new.id, new.tenant_id, new.student_id, new.enrolment_id, new.kind, new.certificate_no, new.issued_on, new.issued_by, new.details, new.created_at)
        is distinct from
        row(old.id, old.tenant_id, old.student_id, old.enrolment_id, old.kind, old.certificate_no, old.issued_on, old.issued_by, old.details, old.created_at)
  then
    raise exception 'Certificate % cannot be changed. Cancel it and issue a new one.', old.certificate_no using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger certificate_immutable before update or delete on certificate
  for each row execute function block_certificate_mutation();
create trigger audit_certificate after insert or update on certificate
  for each row execute function audit_row_change();

alter table certificate enable row level security;
alter table certificate force row level security;
create policy tenant_isolation on certificate
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update on certificate to erp_app;

-- One photo for each student, kept like homework photos in document_blob.
create unique index document_student_photo on document (owner_id)
  where owner_type = 'student' and category = 'photo' and deleted_at is null;
