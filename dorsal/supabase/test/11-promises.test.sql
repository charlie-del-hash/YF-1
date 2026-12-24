-- What 0017 promises. Every one of these failed before it, on a real project.

begin;

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000011' || lpad(i::text,2,'0'))::uuid, 'p11_' || i || '@test.invalid'
  from generate_series(1, 9) i;
-- 1 hosts and is a woman. 8 moderates. 9 is a man. The rest are newcomers.
insert into profiles (id, display_name, birth_year, distrito, gender)
select ('00000000-0000-0000-0000-0000000011' || lpad(i::text,2,'0'))::uuid, 'Q' || i, 1990, 'Centro',
       case when i = 1 then 'mujer' else 'hombre' end::gender_decl
  from generate_series(1, 9) i;
update profiles set is_admin = true where id = '00000000-0000-0000-0000-000000001108';
insert into user_sports (user_id, sport, level_norm)
select ('00000000-0000-0000-0000-0000000011' || lpad(i::text,2,'0'))::uuid, 'running', 5
  from generate_series(1, 9) i;
insert into venues (id, name, kind, distrito, lat, lng) values
  ('00000000-0000-0000-0000-0000000011f1', 'Retiro', 'parque', 'Retiro', 40.42, -3.68),
  ('00000000-0000-0000-0000-0000000011f2', 'Casa de Campo', 'parque', 'Latina', 40.41, -3.75);

-- a1 capacity · a2 moved · a3 finished · a4 audience · a5 suspended host
-- a6 weekly, cancelled one week · a7 weekly, stopped · a8 across the clocks
-- a9 promoted late · aa a waitlist and a block
insert into plans (id, host_id, sport, starts_at, created_at, distrito, level_min, level_max,
                   level_display, capacity, venue_id, recurring_rule)
select ('00000000-0000-0000-0000-0000000011' || t.k)::uuid,
       ('00000000-0000-0000-0000-0000000011' || t.host)::uuid,
       'running', t.at, t.made, 'Retiro', 1, 10, 'x', t.cap, '00000000-0000-0000-0000-0000000011f1', t.rule
  from (values
    ('a1', '01', now() + interval '3 days',  now(), 2, null),
    ('a2', '01', now() + interval '3 days',  now(), 6, null),
    ('a3', '01', now() - interval '3 hours', now() - interval '9 days', 2, null),
    ('a4', '01', now() + interval '3 days',  now(), 6, null),
    ('a5', '02', now() + interval '3 days',  now(), 6, null),
    ('a6', '01', now() + interval '1 day',   now(), 6, 'weekly'),
    ('a7', '01', now() + interval '1 day',   now(), 6, 'weekly'),
    ('a8', '01', timestamptz '2025-10-21 19:30 Europe/Madrid', timestamptz '2025-10-01 00:00 UTC', 6, 'weekly'),
    ('a9', '01', now() + interval '3 hours', now(), 2, null),
    ('aa', '01', now() + interval '3 days',  now(), 2, null)
  ) as t(k, host, at, made, cap, rule);

set role authenticated;

-- ── 1. more plazas go to whoever was waiting ────────────────────────────────
do $$
declare v_status join_status; v_plan plans%rowtype;
begin
  perform test_as('00000000-0000-0000-0000-000000001103'); perform join_plan('00000000-0000-0000-0000-0000000011a1');
  perform test_as('00000000-0000-0000-0000-000000001104'); perform join_plan('00000000-0000-0000-0000-0000000011a1');
  perform test_as('00000000-0000-0000-0000-000000001105');
  assert join_plan('00000000-0000-0000-0000-0000000011a1') = 'waitlist', 'the plan was not full';

  perform test_as('00000000-0000-0000-0000-000000001101');
  update plans set capacity = 4 where id = '00000000-0000-0000-0000-0000000011a1';

  select status into v_status from plan_participants
   where plan_id = '00000000-0000-0000-0000-0000000011a1' and user_id = '00000000-0000-0000-0000-000000001105';
  assert v_status = 'joined', 'the waitlist did not move when there was room: ' || v_status;
  select * into v_plan from plans where id = '00000000-0000-0000-0000-0000000011a1';
  assert v_plan.status = 'open' and v_plan.joined_count = 3, 'three of four, and it says ' || v_plan.status;

  -- And down again: a plan with nobody else's room in it is full.
  update plans set capacity = 3 where id = '00000000-0000-0000-0000-0000000011a1';
  select * into v_plan from plans where id = '00000000-0000-0000-0000-0000000011a1';
  assert v_plan.status = 'full', 'three of three, and it says ' || v_plan.status;
  raise notice 'ok  raising the capacity moves the waitlist, in order';
end $$;

-- ── 2. nobody pays for somebody else's change of plan ───────────────────────
do $$
begin
  perform test_as('00000000-0000-0000-0000-000000001103'); perform join_plan('00000000-0000-0000-0000-0000000011a2');
  -- now() does not advance inside a transaction, so say they joined yesterday.
  reset role;
  update plan_participants set joined_at = now() - interval '1 day'
   where plan_id = '00000000-0000-0000-0000-0000000011a2';
  set role authenticated;
  perform test_as('00000000-0000-0000-0000-000000001101');
  update plans set starts_at = now() + interval '5 hours' where id = '00000000-0000-0000-0000-0000000011a2';

  perform test_as('00000000-0000-0000-0000-000000001103');
  assert leave_cost('00000000-0000-0000-0000-0000000011a2') = 'early_cancel',
    'moved from Saturday to tonight, and it would cost them a falta';

  -- Whoever signs up knowing it is tonight is held to tonight.
  reset role;
  update plans set moved_at = now() - interval '1 minute' where id = '00000000-0000-0000-0000-0000000011a2';
  set role authenticated;
  perform test_as('00000000-0000-0000-0000-000000001104'); perform join_plan('00000000-0000-0000-0000-0000000011a2');
  assert leave_cost('00000000-0000-0000-0000-0000000011a2') = 'late_cancel',
    'the change excused somebody who joined after it';

  -- And a day is enough to have found out.
  reset role;
  update plan_participants set joined_at = now() - interval '4 days'
   where plan_id = '00000000-0000-0000-0000-0000000011a2' and user_id = '00000000-0000-0000-0000-000000001103';
  update plans set moved_at = now() - interval '25 hours' where id = '00000000-0000-0000-0000-0000000011a2';
  set role authenticated;
  perform test_as('00000000-0000-0000-0000-000000001103');
  assert leave_cost('00000000-0000-0000-0000-0000000011a2') = 'late_cancel', 'an old change excuses for ever';
  raise notice 'ok  a host moving the plan costs nobody a falta';
end $$;

do $$
begin
  perform test_as('00000000-0000-0000-0000-000000001103'); perform join_plan('00000000-0000-0000-0000-0000000011a9');
  perform test_as('00000000-0000-0000-0000-000000001104'); perform join_plan('00000000-0000-0000-0000-0000000011a9');
  perform test_as('00000000-0000-0000-0000-000000001105'); perform join_plan('00000000-0000-0000-0000-0000000011a9');
  perform test_as('00000000-0000-0000-0000-000000001103');
  assert leave_plan('00000000-0000-0000-0000-0000000011a9') = 'late_cancel', 'three hours out is a falta';

  perform test_as('00000000-0000-0000-0000-000000001105');
  assert leave_plan('00000000-0000-0000-0000-0000000011a9') = 'early_cancel',
    'lifted off the waitlist three hours before, and charged for not being ready';
  assert join_plan('00000000-0000-0000-0000-0000000011a9') = 'joined', 'could not come back';
  assert leave_cost('00000000-0000-0000-0000-0000000011a9') = 'late_cancel', 'coming back kept the excuse';
  raise notice 'ok  a last-minute promotion can be turned down for free, once';
end $$;

-- ── 3. what has finished is history ─────────────────────────────────────────
do $$
declare n int;
begin
  reset role;
  insert into plan_participants (plan_id, user_id, status) values
    ('00000000-0000-0000-0000-0000000011a3', '00000000-0000-0000-0000-000000001103', 'joined'),
    ('00000000-0000-0000-0000-0000000011a3', '00000000-0000-0000-0000-000000001104', 'waitlist');
  set role authenticated;

  perform test_as('00000000-0000-0000-0000-000000001103');
  begin
    perform leave_plan('00000000-0000-0000-0000-0000000011a3');
    assert false, 'somebody left a plan that was over';
  exception when others then assert sqlerrm = 'plan_started', 'wrong refusal: ' || sqlerrm; end;

  perform test_as('00000000-0000-0000-0000-000000001101');
  update plans set starts_at = now() + interval '9 days' where id = '00000000-0000-0000-0000-0000000011a3';
  get diagnostics n = row_count;
  assert n = 0, 'a finished plan was moved into the future with everyone still in it';
  begin
    perform cancel_plan('00000000-0000-0000-0000-0000000011a3', 'tarde');
    assert false, 'a finished plan was cancelled, and with it who came';
  exception when others then assert sqlerrm = 'plan_finished', 'wrong refusal: ' || sqlerrm; end;

  begin
    update plans set starts_at = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000011a4';
    assert false, 'a plan was moved into the past';
  exception when insufficient_privilege then null; end;
  raise notice 'ok  a finished plan cannot be left, moved or cancelled';
end $$;

-- ── 4. who it is for is settled once somebody is in it ──────────────────────
do $$
begin
  perform test_as('00000000-0000-0000-0000-000000001101');
  update plans set audience = 'solo_mujeres' where id = '00000000-0000-0000-0000-0000000011a4';
  update plans set audience = 'todos'        where id = '00000000-0000-0000-0000-0000000011a4';

  perform test_as('00000000-0000-0000-0000-000000001109'); perform join_plan('00000000-0000-0000-0000-0000000011a4');
  perform test_as('00000000-0000-0000-0000-000000001101');
  begin
    update plans set audience = 'solo_mujeres' where id = '00000000-0000-0000-0000-0000000011a4';
    assert false, 'the plan disappeared from under a man who was going';
  exception when others then assert sqlerrm = 'audience_locked', 'wrong refusal: ' || sqlerrm; end;

  -- And the API holds the rule the form does: only a woman makes one.
  perform test_as('00000000-0000-0000-0000-000000001109');
  begin
    insert into plans (host_id, sport, starts_at, distrito, level_min, level_max, level_display, capacity, audience)
    values ('00000000-0000-0000-0000-000000001109', 'running', now() + interval '2 days', 'Centro', 1, 10, 'x', 4, 'solo_mujeres');
    assert false, 'a man hosted a solo mujeres plan through the API';
  exception when insufficient_privilege then null; end;
  raise notice 'ok  the audience of a plan is fixed once somebody has joined it';
end $$;

-- ── 5. a weekly plan: this week, or all of them ─────────────────────────────
do $$
declare v_next plans%rowtype; n int;
begin
  perform test_as('00000000-0000-0000-0000-000000001101');
  perform cancel_plan('00000000-0000-0000-0000-0000000011a6', 'Lluvia', false);
  select count(*) into n from plans where series_id = '00000000-0000-0000-0000-0000000011a6' and status <> 'cancelled';
  assert n = 1, 'one cancelled week should leave exactly one ahead, saw ' || n;
  select * into v_next from plans where series_id = '00000000-0000-0000-0000-0000000011a6' and status <> 'cancelled';
  assert v_next.recurring_rule = 'weekly' and v_next.joined_count = 0, 'the next week is not a fresh weekly plan';
  assert v_next.starts_at > now() + interval '7 days', 'the next week is not next week';
  assert (select status = 'cancelled' and recurring_rule is null from plans
           where id = '00000000-0000-0000-0000-0000000011a6'), 'the cancelled week still repeats';

  -- The default is what the old two-argument call meant.
  perform cancel_plan('00000000-0000-0000-0000-0000000011a7', 'Lesión');
  perform materialise_my_recurring();
  select count(*) into n from plans where series_id = '00000000-0000-0000-0000-0000000011a7' and status <> 'cancelled';
  assert n = 0, 'a series the host stopped came back';
  raise notice 'ok  the host decides whether a cancelled week ends the series';
end $$;

do $$
declare v_clock text;
begin
  -- a8 ran on a Tuesday at 19:30 in October 2025, before the clocks changed.
  -- Whatever day this test runs, summer or winter, the hour is the hour.
  select to_char(starts_at at time zone 'Europe/Madrid', 'ID HH24:MI') into v_clock from plans
   where series_id = '00000000-0000-0000-0000-0000000011a8' and starts_at > now();
  assert v_clock = '2 19:30', 'the weekly plan came back at ' || coalesce(v_clock, 'no time at all');
  raise notice 'ok  a weekly plan keeps its hour when the clocks change';
end $$;

-- ── 6. a waitlist and a block ───────────────────────────────────────────────
do $$
declare n int;
begin
  perform test_as('00000000-0000-0000-0000-000000001103'); perform join_plan('00000000-0000-0000-0000-0000000011aa');
  perform test_as('00000000-0000-0000-0000-000000001104'); perform join_plan('00000000-0000-0000-0000-0000000011aa');
  perform test_as('00000000-0000-0000-0000-000000001105'); perform join_plan('00000000-0000-0000-0000-0000000011aa');
  perform test_as('00000000-0000-0000-0000-000000001106'); perform join_plan('00000000-0000-0000-0000-0000000011aa');
  -- 5 is only waiting, blocks 3 and walks away. There is no plaza in that.
  perform test_as('00000000-0000-0000-0000-000000001105');
  perform block_user('00000000-0000-0000-0000-000000001103');
  perform leave_plan_safety('00000000-0000-0000-0000-0000000011aa');
  reset role;
  select count(*) into n from plan_participants where plan_id = '00000000-0000-0000-0000-0000000011aa' and status = 'joined';
  set role authenticated;
  assert n = 2, 'leaving the waitlist promoted somebody past the capacity: ' || n;
  raise notice 'ok  walking away from a waitlist gives nobody a plaza that was not there';
end $$;

-- ── 7. suspended means suspended ────────────────────────────────────────────
do $$
declare v_plan plans%rowtype; n int;
begin
  -- 2 hosts a5 and is in a4; both are ahead.
  perform test_as('00000000-0000-0000-0000-000000001102'); perform join_plan('00000000-0000-0000-0000-0000000011a4');
  perform test_as('00000000-0000-0000-0000-000000001103'); perform join_plan('00000000-0000-0000-0000-0000000011a5');
  reset role;
  -- Something finished too, so there is a chat they are still a member of.
  insert into plan_participants (plan_id, user_id, status) values
    ('00000000-0000-0000-0000-0000000011a3', '00000000-0000-0000-0000-000000001102', 'attended');
  set role authenticated;

  perform test_as('00000000-0000-0000-0000-000000001108');
  perform moderate('suspend_user', 'acoso', '00000000-0000-0000-0000-000000001102');

  select * into v_plan from plans where id = '00000000-0000-0000-0000-0000000011a5';
  assert v_plan.status = 'cancelled' and v_plan.cancelled_reason is not null,
    'people are still going to meet a suspended host';
  reset role;
  select count(*) into n from plan_participants
   where user_id = '00000000-0000-0000-0000-000000001102' and status in ('joined','waitlist');
  set role authenticated;
  assert n = 0, 'a suspended account is still holding a plaza';

  perform test_as('00000000-0000-0000-0000-000000001102');
  begin
    insert into messages (plan_id, user_id, body)
    values ('00000000-0000-0000-0000-0000000011a3', '00000000-0000-0000-0000-000000001102', 'sigo aquí');
    assert false, 'a suspended account wrote in a chat';
  exception when insufficient_privilege then null; end;
  begin
    insert into plans (host_id, sport, starts_at, distrito, level_min, level_max, level_display, capacity)
    values ('00000000-0000-0000-0000-000000001102', 'running', now() + interval '2 days', 'Centro', 1, 10, 'x', 4);
    assert false, 'a suspended account created a plan';
  exception when insufficient_privilege then null; end;

  -- Even one that was made some other way is not on a share link.
  reset role;
  insert into plans (id, host_id, sport, starts_at, distrito, level_min, level_max, level_display, capacity)
  values ('00000000-0000-0000-0000-0000000011ab', '00000000-0000-0000-0000-000000001102', 'running',
          now() + interval '2 days', 'Centro', 1, 10, 'x', 4);
  set role anon;
  assert not exists (select 1 from public_plan_preview('00000000-0000-0000-0000-0000000011ab')),
    'a suspended host is on a public page';
  reset role;
  set role authenticated;
  raise notice 'ok  a suspended account cannot write, host or hold a plaza';
end $$;

-- ── 8. and the helpers are nobody's to call ─────────────────────────────────
do $$
begin
  assert not has_schema_privilege('authenticated', 'private', 'USAGE')
     and not has_schema_privilege('anon', 'private', 'USAGE'), 'the API can reach the private schema';
  assert not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private'
       and (has_function_privilege('authenticated', p.oid, 'execute')
         or has_function_privilege('anon', p.oid, 'execute'))), 'the API can execute a private function';
  assert not exists (select 1 from plans_needing_people(400) id join plans p using (id) where p.is_seed),
    'an example plan was offered as one that needs people';
  raise notice 'ok  the private helpers stay private';
end $$;

rollback;
