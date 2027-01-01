-- 0020 · Keep login secrets out of sight
--
-- 1. Recovery codes were stored as readable text. Keep only a hash of each;
--    the codes people saved still work. Same rule as hashRecoveryCode() in
--    api/src/auth/totp.ts.
-- 2. The audit trail copies whole rows, so app_user rows put password hashes,
--    authenticator secrets and recovery codes into the history. Leave those
--    three out from now on. Entries already written stay as they are: the
--    history is append-only, so people with two-factor should renew theirs.

create or replace function audit_row_change() returns trigger
language plpgsql as $$
declare
  v_secret constant text[] := array['password_hash', 'mfa_secret', 'mfa_recovery_codes'];
  v_before jsonb;
  v_after  jsonb;
  v_actor  uuid;
  v_label  text;
begin
  if tg_op = 'DELETE' then
    v_before := to_jsonb(old);
  elsif tg_op = 'INSERT' then
    v_after := to_jsonb(new);
  else
    v_before := to_jsonb(old);
    v_after  := to_jsonb(new);
    if v_before = v_after then
      return new;
    end if;
  end if;

  v_actor := app_current_user();
  if v_actor is not null then
    select display_name into v_label from app_user where id = v_actor;
  end if;

  insert into audit_log (tenant_id, actor_user_id, actor_label, action, entity_type,
                         entity_id, before_data, after_data)
  values (
    app_current_tenant(),
    v_actor,
    v_label,
    lower(tg_op),
    tg_table_name,
    coalesce((v_after ->> 'id'), (v_before ->> 'id')),
    v_before - v_secret,
    v_after - v_secret
  );

  return coalesce(new, old);
end $$;

-- Safe to run twice: a hash is left alone.
update app_user u
   set mfa_recovery_codes = array(
         select case when c ~ '^[0-9a-f]{64}$' then c
                     else encode(sha256(convert_to(
                            u.id::text || ':' || regexp_replace(upper(c), '[^A-Z0-9]', '', 'g'), 'UTF8')), 'hex')
                end
           from unnest(u.mfa_recovery_codes) c)
 where exists (select 1 from unnest(u.mfa_recovery_codes) c where c !~ '^[0-9a-f]{64}$');
