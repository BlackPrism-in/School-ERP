-- 0019 · Close Supabase's own web API to our tables
--
-- Supabase lets its public keys (roles anon and authenticated) read and write
-- every new table in this schema. Row-level security stops that on all tables
-- but four that have none: permission, role_permission, user_role and
-- password_reset_token. With a public key, someone could make themselves an
-- administrator. EduNova never uses that API: everything goes through our own
-- server as erp_app. So take the access away, now and for tables to come.

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    -- These roles exist on Supabase only, not on a plain Postgres.
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;
end $$;
