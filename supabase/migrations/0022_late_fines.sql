-- 0022 · Late fines, waivers and fee reminders
--
-- A fine is worked out, never stored: it follows from the due date, the terms
-- the bill was sent with, and the day the fee itself was paid. So it grows by
-- itself, stops by itself, and comes back if a cheque bounces.

-- One rule for the school. Percent stays possible in the table but is not
-- offered anywhere.
create unique index fine_rule_school_idx on fine_rule (tenant_id) where fee_head_id is null;
create trigger audit_fine_rule after insert or update or delete on fine_rule
  for each row execute function audit_row_change();

-- The terms travel with the bill. Changing the school's rule must not reach
-- back and charge a family that has already paid.
alter table invoice
  add column fine_type       text check (fine_type in ('per_day', 'fixed')),
  add column fine_value      numeric(12,2) check (fine_value > 0),
  add column fine_max        numeric(12,2) check (fine_max > 0),
  add column fine_grace_days int check (fine_grace_days >= 0),
  add constraint invoice_fine_terms check (
    (fine_type is null and fine_value is null and fine_max is null and fine_grace_days is null)
    or (fine_value is not null and fine_grace_days is not null and (fine_type = 'fixed' or fine_max is not null))
  );

comment on column invoice.fine_amount is
  'Not used for late fines: those are derived. See invoice_balance.fine_amount.';

create table fine_waiver (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenant(id) on delete cascade,
  invoice_id  uuid not null references invoice(id) on delete restrict,
  amount      numeric(12,2) not null check (amount > 0),
  -- No more fine on this bill after this day.
  stops_fine  boolean not null default false,
  reason      text not null check (length(trim(reason)) >= 3),
  waived_by   uuid not null references app_user(id) on delete restrict,
  waived_on   date not null,
  created_at  timestamptz not null default now()
);
create index fine_waiver_invoice_idx on fine_waiver (invoice_id);
create trigger audit_fine_waiver after insert or update or delete on fine_waiver
  for each row execute function audit_row_change();

alter table fine_waiver enable row level security;
alter table fine_waiver force row level security;
create policy tenant_isolation on fine_waiver
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update, delete on fine_waiver to erp_app;

-- The office has agreed something with this family: do not chase them.
alter table student add column fee_reminders boolean not null default true;

-- "When was this family last reminded, and did it arrive?"
create index alert_fee_reminder_idx on alert ((params ->> 'studentId'), created_at desc)
  where kind = 'fee_reminder';

-- Same columns as before, in the same order, with the fine now inside
-- net_amount and balance_amount; then the parts it is made of.
create or replace view invoice_balance with (security_invoker = true) as
select
  i.id                                           as invoice_id,
  i.tenant_id,
  i.enrolment_id,
  i.invoice_no,
  i.due_date,
  (i.net_amount + f.fine)::numeric(12,2)         as net_amount,
  p.paid                                         as paid_amount,
  i.net_amount + f.fine - p.paid                 as balance_amount,
  i.net_amount                                   as billed_amount,
  f.fine                                         as fine_amount,
  w.waived                                       as waived_amount,
  -- Will there be more fine tomorrow if nothing is paid?
  (p.settled_on is null and w.stopped_on is null and i.net_amount > 0 and i.fine_type = 'per_day'
    and c.days > 0 and c.charged < i.fine_max)   as fine_growing
from invoice i
join tenant t on t.id = i.tenant_id
-- What has been paid, and the day the fee itself (not the fine) was covered.
cross join lateral (
  select coalesce(sum(a.amount), 0) as paid,
         min(a.paid_on) filter (where a.so_far >= i.net_amount) as settled_on
    from (
      select pa.amount, pay.paid_on,
             sum(pa.amount) over (order by pay.paid_on, pay.created_at, pa.id) as so_far
        from payment_allocation pa
        join payment pay on pay.id = pa.payment_id and pay.status = 'completed'
       where pa.invoice_id = i.id
    ) a
) p
cross join lateral (
  select coalesce(sum(fw.amount), 0) as waived,
         min(fw.waived_on) filter (where fw.stops_fine) as stopped_on
    from fine_waiver fw where fw.invoice_id = i.id
) w
-- Late days count from the due date, or from the day the bill was sent if
-- that was later: nobody is late for a bill they had not been given.
cross join lateral (
  select d.days,
         case when i.fine_type is null or i.net_amount = 0 or d.days <= 0 then 0
              when i.fine_type = 'fixed' then i.fine_value
              else least(i.fine_value * d.days, i.fine_max) end as charged
    from (select least((now() at time zone t.timezone)::date, p.settled_on, w.stopped_on)
                 - greatest(i.due_date, i.issue_date) - coalesce(i.fine_grace_days, 0) as days) d
) c
-- A fine already paid stays charged, so a waiver or a change of terms can
-- never leave a bill overpaid.
cross join lateral (
  select greatest(c.charged - w.waived, p.paid - i.net_amount, 0)::numeric(12,2) as fine
) f
where i.status <> 'cancelled';

comment on view invoice_balance is
  'Authoritative outstanding balance, late fine included. Never store this on invoice; derive it.';
