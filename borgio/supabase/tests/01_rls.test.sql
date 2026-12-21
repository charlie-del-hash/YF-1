-- RLS, column-privilege and function-privilege tests.
--
-- Runs inside one transaction that is rolled back, against a database with all
-- migrations applied (local stack, CI, or a scratch copy). Each check raises on
-- failure, so psql -v ON_ERROR_STOP=1 exits non-zero on the first broken rule.
--
--   bash supabase/run-sql-tests.sh

begin;

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email, is_anonymous) values
  ('a0000000-0000-4000-8000-00000000000a', 'ana@test.local', false),
  ('b0000000-0000-4000-8000-00000000000b', 'bea@test.local', false),
  ('c0000000-0000-4000-8000-00000000000c', null, true);

insert into public.financial_passports (user_id, fields) values
  ('a0000000-0000-4000-8000-00000000000a',
   '{"employment.net_monthly_income":{"value":265000,"source":"document","as_of":"2026-12-01","confidence":"document_verified"}}');

insert into public.missions (id, user_id, kind) values
  ('a1000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-00000000000a', 'home_affordability');
insert into public.mission_steps (mission_id, user_id, idx, key, agent, kind) values
  ('a1000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-00000000000a', 0, 'gather', 'passport', 'gather');
insert into public.approvals (user_id, mission_id, agent, action) values
  ('a0000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000a', 'mortgage', 'activate_plan');
insert into public.audit_log (user_id, actor, event) values
  ('a0000000-0000-4000-8000-00000000000a', 'agent', 'mission.started');
insert into public.chat_messages (user_id, sender, agent, body) values
  ('a0000000-0000-4000-8000-00000000000a', 'agent', 'coordinator', 'hola');
insert into public.recurring_costs (user_id, name, category, amount_cents) values
  ('a0000000-0000-4000-8000-00000000000a', 'Netflix', 'streaming', 1799);
insert into public.savings_goals (user_id, name, target_cents) values
  ('a0000000-0000-4000-8000-00000000000a', 'Colchón', 1000000);
insert into public.documents (user_id, doc_type, file_name, storage_path, mime_type, size_bytes) values
  ('a0000000-0000-4000-8000-00000000000a', 'payslip', 'n.pdf',
   'a0000000-0000-4000-8000-00000000000a/x-n.pdf', 'application/pdf', 100);
insert into public.waitlist (email) values ('someone@test.local');

-- ------------------------------------------- 1. profiles created by trigger
do $$ begin
  if (select count(*) from public.profiles where id in (
        'a0000000-0000-4000-8000-00000000000a',
        'b0000000-0000-4000-8000-00000000000b',
        'c0000000-0000-4000-8000-00000000000c')) <> 3 then
    raise exception 'FAIL 1: handle_new_user did not create profiles';
  end if;
end $$;

-- ------------------------------------------------- 2. owner reads own rows
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

do $$ begin
  if (select count(*) from public.financial_passports) <> 1 then raise exception 'FAIL 2a: owner cannot read passport'; end if;
  if (select count(*) from public.missions) <> 1 then raise exception 'FAIL 2b: owner cannot read missions'; end if;
  if (select count(*) from public.mission_steps) <> 1 then raise exception 'FAIL 2c: owner cannot read steps'; end if;
  if (select count(*) from public.approvals) <> 1 then raise exception 'FAIL 2d: owner cannot read approvals'; end if;
  if (select count(*) from public.audit_log) <> 1 then raise exception 'FAIL 2e: owner cannot read audit'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL 2f: owner should see exactly own profile'; end if;
  if (select count(*) from public.waitlist) <> 0 then raise exception 'FAIL 2g: non-admin can read waitlist'; end if;
end $$;

-- -------------------------- 3. owner cannot write agent state or the audit
do $$ begin
  begin
    insert into public.audit_log (user_id, actor, event)
    values ('a0000000-0000-4000-8000-00000000000a', 'agent', 'forged');
    raise exception 'FAIL 3a: user could insert into audit_log';
  exception when insufficient_privilege then null; end;

  begin
    insert into public.missions (user_id, kind) values ('a0000000-0000-4000-8000-00000000000a', 'cut_spending');
    raise exception 'FAIL 3b: user could insert a mission';
  exception when insufficient_privilege then null; end;

  begin
    update public.approvals set status = 'approved', decided_at = now();
    raise exception 'FAIL 3c: user could decide an approval directly';
  exception when insufficient_privilege then null; end;

  begin
    update public.mission_steps set status = 'done';
    raise exception 'FAIL 3d: user could update a mission step';
  exception when insufficient_privilege then null; end;

  begin
    delete from public.audit_log;
    raise exception 'FAIL 3e: user could delete audit rows';
  exception when insufficient_privilege then null; end;
end $$;

-- ------------------------------------ 4. profile columns the user may write
do $$ begin
  update public.profiles set display_name = 'Ana' where id = 'a0000000-0000-4000-8000-00000000000a';
  if not found then raise exception 'FAIL 4a: owner cannot update display_name'; end if;

  begin
    update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-00000000000a';
    raise exception 'FAIL 4b: user could make themselves admin';
  exception when insufficient_privilege then null; end;

  begin
    update public.profiles set is_demo = true where id = 'a0000000-0000-4000-8000-00000000000a';
    raise exception 'FAIL 4c: user could flip is_demo';
  exception when insufficient_privilege then null; end;

  update public.profiles set display_name = 'x' where id = 'b0000000-0000-4000-8000-00000000000b';
  if found then raise exception 'FAIL 4d: user updated someone else''s profile'; end if;
end $$;

-- ------------------------------------------------------ 5. provenance guard
do $$ begin
  begin
    update public.financial_passports
       set fields = fields || '{"accounts.liquid_savings":{"value":100,"source":"bank","as_of":"2026-12-01","confidence":"bank_verified"}}'
     where user_id = 'a0000000-0000-4000-8000-00000000000a';
    raise exception 'FAIL 5a: user could self-mark a field as bank_verified';
  exception when insufficient_privilege then null; end;

  begin
    update public.financial_passports
       set fields = jsonb_set(fields, '{employment.net_monthly_income,value}', '999999')
     where user_id = 'a0000000-0000-4000-8000-00000000000a';
    raise exception 'FAIL 5b: user could change a verified value and keep it verified';
  exception when insufficient_privilege then null; end;

  -- Editing a value is fine if it honestly becomes self-reported again.
  update public.financial_passports
     set fields = fields || '{"employment.net_monthly_income":{"value":270000,"source":"manual","as_of":"2026-12-19","confidence":"self_reported"}}'
   where user_id = 'a0000000-0000-4000-8000-00000000000a';
  if not found then raise exception 'FAIL 5c: user cannot edit own value as self_reported'; end if;

  begin
    update public.financial_passports
       set fields = fields || '{"x":{"nope":1}}'
     where user_id = 'a0000000-0000-4000-8000-00000000000a';
    raise exception 'FAIL 5d: malformed field accepted';
  exception when invalid_parameter_value then null; end;
end $$;

-- --------------------------------------------- 6. chat: users speak as users
do $$ begin
  insert into public.chat_messages (user_id, sender, body)
  values ('a0000000-0000-4000-8000-00000000000a', 'user', '¿Puedo comprar?');

  begin
    insert into public.chat_messages (user_id, sender, body)
    values ('a0000000-0000-4000-8000-00000000000a', 'agent', 'Sí, aprobado');
    raise exception 'FAIL 6a: user could post as an agent';
  exception when insufficient_privilege then null; end;

  begin
    insert into public.chat_messages (user_id, sender, body)
    values ('b0000000-0000-4000-8000-00000000000b', 'user', 'spoof');
    raise exception 'FAIL 6b: user could post into someone else''s chat';
  exception when insufficient_privilege then null; end;
end $$;

-- ------------------------------------------------- 7. second user sees nothing
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';

do $$ begin
  if (select count(*) from public.financial_passports) <> 0 then raise exception 'FAIL 7a: B reads A passport'; end if;
  if (select count(*) from public.missions) <> 0 then raise exception 'FAIL 7b: B reads A missions'; end if;
  if (select count(*) from public.mission_steps) <> 0 then raise exception 'FAIL 7c: B reads A steps'; end if;
  if (select count(*) from public.approvals) <> 0 then raise exception 'FAIL 7d: B reads A approvals'; end if;
  if (select count(*) from public.audit_log) <> 0 then raise exception 'FAIL 7e: B reads A audit'; end if;
  if (select count(*) from public.chat_messages) <> 0 then raise exception 'FAIL 7f: B reads A chat'; end if;
  if (select count(*) from public.recurring_costs) <> 0 then raise exception 'FAIL 7g: B reads A costs'; end if;
  if (select count(*) from public.savings_goals) <> 0 then raise exception 'FAIL 7h: B reads A goals'; end if;
  if (select count(*) from public.documents) <> 0 then raise exception 'FAIL 7i: B reads A documents'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL 7j: B sees other profiles'; end if;

  update public.recurring_costs set amount_cents = 1;
  if found then raise exception 'FAIL 7k: B updated A costs'; end if;
  delete from public.savings_goals;
  if found then raise exception 'FAIL 7l: B deleted A goals'; end if;

  begin
    insert into public.financial_passports (user_id, fields)
    values ('a0000000-0000-4000-8000-00000000000a', '{}');
    raise exception 'FAIL 7m: B wrote a passport for A';
  exception when insufficient_privilege or unique_violation then null; end;
end $$;

-- B is not anonymous, so cannot start a demo on a real account.
do $$ begin
  begin
    perform public.start_demo('es');
    raise exception 'FAIL 7n: a real account could start demo mode';
  exception when insufficient_privilege then null; end;
end $$;

-- ------------------------------------------------------ 8. anon reads nothing
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $$
declare t text;
begin
  foreach t in array array['profiles','financial_passports','documents','missions','mission_steps',
                           'agent_tasks','approvals','audit_log','connected_apps','savings_goals',
                           'recurring_costs','waitlist','chat_messages'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FAIL 8: anon can select from %', t;
    exception when insufficient_privilege then null; end;
  end loop;

  begin
    insert into public.waitlist (email) values ('spam@test.local');
    raise exception 'FAIL 8b: anon can insert into waitlist directly';
  exception when insufficient_privilege then null; end;
end $$;

-- -------------------------------------------- 9. admin can read everything
reset role;
update public.profiles set role = 'admin' where id = 'b0000000-0000-4000-8000-00000000000b';
set local role authenticated;
set local request.jwt.claims = '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}';

do $$ begin
  -- Scoped to this file's fixtures: the database may hold other users' rows.
  if (select count(*) from public.financial_passports where user_id = 'a0000000-0000-4000-8000-00000000000a') <> 1 then
    raise exception 'FAIL 9a: admin cannot read another user''s passport';
  end if;
  if (select count(*) from public.waitlist where email = 'someone@test.local') <> 1 then raise exception 'FAIL 9b: admin cannot read waitlist'; end if;
  -- Admin reads; admin does not write other people's rows.
  update public.recurring_costs set amount_cents = 1 where user_id = 'a0000000-0000-4000-8000-00000000000a';
  if found then raise exception 'FAIL 9c: admin updated another user''s costs'; end if;
end $$;

-- ------------------------------------------------------------ 10. demo copy
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-4000-8000-00000000000c","role":"authenticated","is_anonymous":true}';

do $$ begin
  perform public.start_demo('es');
  perform public.start_demo('es'); -- idempotent
  if not (select is_demo from public.profiles where id = 'c0000000-0000-4000-8000-00000000000c') then
    raise exception 'FAIL 10a: demo profile not flagged';
  end if;
  if (select count(*) from public.recurring_costs) < 5 then raise exception 'FAIL 10b: demo costs not copied'; end if;
  if (select count(*) from public.savings_goals) <> 2 then raise exception 'FAIL 10c: demo goals not copied once'; end if;
  if (select fields -> 'accounts.liquid_savings' ->> 'confidence' from public.financial_passports) <> 'bank_verified' then
    raise exception 'FAIL 10d: demo provenance not copied';
  end if;
  if (select fields -> 'accounts.liquid_savings' ->> 'as_of' from public.financial_passports) is null then
    raise exception 'FAIL 10e: demo as_of not resolved';
  end if;
  if (select count(*) from public.audit_log where event = 'demo.started') <> 1 then
    raise exception 'FAIL 10f: demo start not audited exactly once';
  end if;

  -- Demo (anonymous) sessions may not upload, not even into their own folder.
  begin
    insert into public.documents (user_id, doc_type, file_name, storage_path, mime_type, size_bytes)
    values ('c0000000-0000-4000-8000-00000000000c', 'payslip', 'n.pdf',
            'c0000000-0000-4000-8000-00000000000c/x-n.pdf', 'application/pdf', 100);
    raise exception 'FAIL 10g: a demo session could register a document';
  exception when insufficient_privilege then null; end;

  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('documents', 'c0000000-0000-4000-8000-00000000000c/demo.pdf', 'c0000000-0000-4000-8000-00000000000c');
    raise exception 'FAIL 10h: a demo session could upload into storage';
  exception when insufficient_privilege then null; end;
end $$;

-- -------------------------------- 11. function privileges, from the catalogue
reset role;
do $$
declare
  anon_fns text;
  auth_fns text;
begin
  select string_agg(p.proname, ',' order by p.proname) into anon_fns
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute');
  if anon_fns is not null then
    raise exception 'FAIL 11a: anon can execute public functions: %', anon_fns;
  end if;

  select string_agg(p.proname, ',' order by p.proname) into auth_fns
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute');
  if auth_fns is distinct from 'is_admin,start_demo' then
    raise exception 'FAIL 11b: authenticated can execute unexpected functions: %', auth_fns;
  end if;

  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) then
    raise exception 'FAIL 11c: a public table has RLS disabled';
  end if;

  if has_schema_privilege('authenticated', 'demo', 'usage') or has_schema_privilege('anon', 'demo', 'usage') then
    raise exception 'FAIL 11d: the demo template schema is reachable from the API';
  end if;

  if has_schema_privilege('authenticated', 'ops', 'usage') or has_schema_privilege('anon', 'ops', 'usage') then
    raise exception 'FAIL 11e: the ops schema (rate limits, error log) is reachable from the API';
  end if;
  if not (has_function_privilege('service_role', 'public.rate_limit_hit(text, integer)', 'execute')
          and has_function_privilege('service_role', 'public.log_app_error(text, text, text, text)', 'execute')
          and has_function_privilege('service_role', 'public.recent_app_errors(integer)', 'execute')
          and has_function_privilege('service_role', 'public.ops_sweep()', 'execute')) then
    raise exception 'FAIL 11f: service_role cannot execute the ops functions';
  end if;
end $$;

-- ------------------------------------------- 11g. shared rate-limit counters
do $$
declare r record;
begin
  select * into r from public.rate_limit_hit('test:11g', 60);
  if r.total <> 1 then raise exception 'FAIL 11g: first hit counted %', r.total; end if;
  select * into r from public.rate_limit_hit('test:11g', 60);
  if r.total <> 2 then raise exception 'FAIL 11g: second hit counted %', r.total; end if;
  if r.reset_at <= now() then raise exception 'FAIL 11g: window already over'; end if;
  -- An expired window starts again at 1.
  update ops.rate_limits set window_start = now() - interval '2 minutes' where key = 'test:11g';
  select * into r from public.rate_limit_hit('test:11g', 60);
  if r.total <> 1 then raise exception 'FAIL 11g: expired window kept counting (%)', r.total; end if;

  perform public.log_app_error('route', '/auth/callback?code=secret', 'boom', 'd1');
  if exists (select 1 from ops.app_errors where path like '%?%') then
    raise exception 'FAIL 11h: an error path kept its query string';
  end if;
  if (select count(*) from public.recent_app_errors(5) where message = 'boom') <> 1 then
    raise exception 'FAIL 11h: the logged error is not listed';
  end if;
end $$;

-- ----------------------------------------------------- 12. audit append-only
do $$ begin
  begin
    update public.audit_log set event = 'tampered';
    raise exception 'FAIL 12: audit_log row was updated even by the owner role';
  exception when insufficient_privilege then null; end;
end $$;

-- ------------------------------------------------- 13. storage folder policy
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';
do $$ begin
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('documents', 'b0000000-0000-4000-8000-00000000000b/evil.pdf', 'a0000000-0000-4000-8000-00000000000a');
    raise exception 'FAIL 13a: user could upload into another user''s folder';
  exception when insufficient_privilege then null; end;

  insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', 'a0000000-0000-4000-8000-00000000000a/ok.pdf', 'a0000000-0000-4000-8000-00000000000a');
end $$;

reset role;
select 'rls tests passed' as result;
rollback;
