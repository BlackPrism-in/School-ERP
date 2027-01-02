-- 0026 · What UDISE+, APAAR and CBSE ask about a student
--
-- Kept on the student, where the audit trail and the school's own walls
-- already are. The codes are the ones printed on the UDISE+ form. There is no
-- Aadhaar number here on purpose: the form does not insist on one, and the
-- portal is the only place that needs it.

alter table student
  add column pen                    text check (pen ~ '^[0-9]{11}$'),
  add column apaar_id               text check (apaar_id ~ '^[0-9]{12}$'),
  add column apaar_consent          boolean,  -- null: nobody has asked the parents
  -- As written in the admission register. A linked parent may have only a pet name.
  add column mother_name            text check (length(mother_name) between 1 and 160),
  add column father_name            text check (length(father_name) between 1 and 160),
  add column guardian_name          text check (length(guardian_name) between 1 and 160),
  add column mother_tongue          smallint check (mother_tongue between 1 and 99),
  add column minority               smallint check (minority between 1 and 7),
  add column below_poverty_line     boolean,
  add column antyodaya              boolean,
  add column disadvantaged          boolean,
  add column special_needs          boolean,
  add column impairment             smallint check (impairment between 1 and 21),
  add column disability_certificate boolean,
  add column disability_percent     smallint check (disability_percent between 0 and 100),
  add column out_of_school          smallint check (out_of_school between 0 and 2),  -- 0 no, 1 back this year, 2 earlier
  add column medium                 smallint check (medium between 1 and 99),
  add column stream                 smallint check (stream between 1 and 5),
  add column rte_admission          boolean,
  -- The year before the student joined. After that the school's own records answer.
  add column before_status          smallint check (before_status between 1 and 4),
  add column before_class           text check (length(before_class) between 1 and 40),
  add column before_result          smallint check (before_result in (1, 3, 4, 6)),
  add column before_percent         numeric(5,2) check (before_percent between 0 and 100),
  add column before_days            smallint check (before_days between 0 and 366);

-- A number given to one child for life.
create unique index student_pen_key on student (tenant_id, pen) where deleted_at is null;
create unique index student_apaar_key on student (tenant_id, apaar_id) where deleted_at is null;

-- Last year's marks are looked up by student, for a whole school at once.
create index exam_result_enrolment_idx on exam_result (enrolment_id);

comment on column student.special_needs is
  'Sensitive personal data under DPDP, with impairment and the two after it. Only the office may read them and every read is audit-logged.';
