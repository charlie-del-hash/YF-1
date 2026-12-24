-- 0017 — six things a plan promised and the database did not hold.
--
-- Every one was reproduced against a real local Supabase before this was
-- written, and each has an assertion in supabase/test/11-promises.test.sql:
--
--   1. A host who raised the capacity left the waitlist where it was. The plan
--      stayed `full` with free plazas, and the next person to arrive walked
--      past whoever had been waiting.
--   2. A weekly plan added 168 hours, not a week. Across a clock change, a
--      19:30 session came back at 18:30 — CLAUDE.md rule 3.
--   3. A suspended account could still write in every chat it was in, create
--      plans, and have them shown on a share link.
--   4. A finished plan could be left (a falta for somebody who had been there,
--      and a waitlisted person "promoted" into last week) and could be moved
--      into the future with everybody still committed to it.
--   5. A plan could become `solo_mujeres` with a man already in it. He stopped
--      being able to see a plan he was signed up to, and nothing told him.
--   6. Cancelling one rained-off week ended the weekly series, silently.
--
-- The app works both before and after this is applied: nothing it reads is new.
-- Safe to run as one transaction in the SQL editor.

-- ── somewhere the API cannot reach ──────────────────────────────────────────
-- Two helpers below act on any plan they are given, so nobody may call them
-- directly. A revoke in `public` would not last: every migration here ends by
-- granting EXECUTE on all of `public` back to authenticated (0009, 0011).
-- PostgREST does not serve this schema and no API role may use it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function viewer_is_suspended() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_suspended from profiles where id = auth.uid()), false);
$$;

-- ── 1. more plazas, and who gets them ───────────────────────────────────────
/*
 * Fills whatever is free from the waitlist, in the order people joined it.
 *
 * Same arithmetic as join_plan(): someone with history may not take the plaza
 * held for a newcomer (0004), a newcomer may. Under the same row lock, so a
 * plaza cannot be given twice.
 */
create function private.fill_from_waitlist(p_plan uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_plan  plans%rowtype;
  v_row   record;
  v_count int;
  v_room  int;
  v_moved int := 0;
begin
  select * into v_plan from plans where id = p_plan for update;
  if not found or v_plan.status in ('cancelled','completed') or v_plan.starts_at <= now() then
    return 0;
  end if;

  select count(*) into v_count from plan_participants
   where plan_id = p_plan and status in ('joined','attended');

  for v_row in
    select pp.user_id, coalesce(r.attended, 0) as done
      from plan_participants pp
      join profiles pr on pr.id = pp.user_id and not pr.is_suspended
      left join user_reliability r on r.user_id = pp.user_id
     where pp.plan_id = p_plan and pp.status = 'waitlist'
     order by pp.joined_at
  loop
    v_room := v_plan.capacity
            - case when v_row.done = 0 then 0
                   else newcomer_reserved(v_plan.capacity, v_plan.min_plans_required) end;
    if v_count < v_room then
      update plan_participants set status = 'joined'
       where plan_id = p_plan and user_id = v_row.user_id;
      v_count := v_count + 1;
      v_moved := v_moved + 1;
    end if;
  end loop;

  return v_moved;
end;
$$;

-- `status` and `filled_at` were only ever recomputed when somebody joined or
-- left (sync_plan_counts), so changing the capacity itself changed neither.
create function plan_capacity_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status in ('open','full') then
    new.status := case when new.joined_count >= new.capacity then 'full' else 'open' end::plan_status;
    if new.status = 'full' and new.filled_at is null then new.filled_at := now(); end if;
  end if;
  return new;
end;
$$;
create trigger plans_capacity_status before update of capacity on plans
  for each row when (new.capacity is distinct from old.capacity)
  execute function plan_capacity_status();

create function plan_capacity_raised() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.fill_from_waitlist(new.id);
  return null;
end;
$$;
create trigger plans_capacity_raised after update of capacity on plans
  for each row when (new.capacity > old.capacity)
  execute function plan_capacity_raised();

-- ── what leaving costs, when it was the plan that changed ───────────────────
-- Two people were being charged a falta for somebody else's decision: whoever
-- signed up for Saturday and was moved to tonight, and whoever was lifted off
-- the waitlist three hours before a plan they had stopped expecting to go to.
alter table plans add column moved_at timestamptz;
comment on column plans.moved_at is
  'Last time the host moved the start by 30 minutes or more, or changed the meeting point, with people already in. Read by leave_cost().';
alter table plan_participants add column promoted_late boolean not null default false;

create function stamp_plan_move() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.starts_at > now()
     and (abs(extract(epoch from (new.starts_at - old.starts_at))) >= 1800
          or new.venue_id is distinct from old.venue_id) then
    new.moved_at := now();
  end if;
  return new;
end;
$$;
create trigger plans_stamp_move before update of starts_at, venue_id on plans
  for each row when (old.joined_count > 0)
  execute function stamp_plan_move();

create or replace function stamp_promotion() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'waitlist' and new.status = 'joined' then
    new.promoted_at := now();
    new.promoted_late := coalesce(
      (select starts_at - now() < late_cancel_threshold() from plans where id = new.plan_id), false);
  elsif new.status = 'joined' and old.status is distinct from new.status then
    -- Came back on their own: an ordinary commitment again.
    new.promoted_late := false;
  end if;
  return new;
end;
$$;

-- Still the only definition of the rule (decision 13): the confirmation asks
-- this, and leave_plan() records what this says.
create or replace function leave_cost(p_plan uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
           when p.starts_at - now() >= late_cancel_threshold() then 'early_cancel'
           when exists (
             select 1 from plan_participants pp
              where pp.plan_id = p.id and pp.user_id = auth.uid()
                and (pp.promoted_late
                     -- A day to find out and decide. Without the limit, one
                     -- change of plan would make every later exit free.
                     or (pp.joined_at < p.moved_at and p.moved_at > now() - interval '24 hours'))
           ) then 'early_cancel'
           else 'late_cancel'
         end
    from plans p
   where p.id = p_plan;
$$;

-- ── 4. what has started is history ──────────────────────────────────────────
-- The live definition from 0002 with one check added. Once a plan has started,
-- "did you go?" is attendance's question (0004) and leaving is not an answer.
create or replace function leave_plan(p_plan uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user     uuid := auth.uid();
  v_plan     plans%rowtype;
  v_status   join_status;
  v_cost     text;
  v_promoted uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  select * into v_plan from plans where id = p_plan for update;
  if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
  if v_plan.host_id = v_user then raise exception 'host_cannot_leave' using errcode = '42501'; end if;

  select status into v_status from plan_participants
   where plan_id = p_plan and user_id = v_user;
  if v_status is null or v_status not in ('joined','waitlist') then
    raise exception 'not_joined' using errcode = '42501';
  end if;

  if v_plan.starts_at <= now() then raise exception 'plan_started' using errcode = '42501'; end if;

  -- Giving up a waitlist place costs nothing: there was never a plaza to lose.
  if v_status = 'waitlist' then
    update plan_participants set status = 'left', left_at = now()
     where plan_id = p_plan and user_id = v_user;
    return 'waitlist_left';
  end if;

  v_cost := leave_cost(p_plan);

  update plan_participants set status = 'left', left_at = now()
   where plan_id = p_plan and user_id = v_user;

  -- A cancelled plan is the host's doing, not the participant's, so leaving one
  -- is never a falta. Nor is there a plaza in it to give to anybody.
  if v_plan.status = 'cancelled' then return v_cost; end if;
  insert into reliability_events (user_id, plan_id, kind) values (v_user, p_plan, v_cost);

  -- First in, first promoted.
  select user_id into v_promoted from plan_participants
   where plan_id = p_plan and status = 'waitlist'
   order by joined_at
   limit 1;

  if v_promoted is not null then
    update plan_participants set status = 'joined'
     where plan_id = p_plan and user_id = v_promoted;
  end if;

  return v_cost;
end;
$$;

-- Leaving because of a block stays open at any moment, started or not. What
-- changes is that nobody is promoted into a plan that is already under way.
create or replace function leave_plan_safety(p_plan uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid(); v_status join_status; v_promoted uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  if not exists (
    select 1 from plans p where p.id = p_plan and (
      is_blocked(v_user, p.host_id)
      or exists (select 1 from plan_participants pp
                  where pp.plan_id = p_plan and is_blocked(v_user, pp.user_id))
    )
  ) then
    raise exception 'no_block_here' using errcode = '42501';
  end if;

  select status into v_status from plan_participants
   where plan_id = p_plan and user_id = v_user;
  if v_status is null or v_status not in ('joined','waitlist') then
    raise exception 'not_joined' using errcode = '42501';
  end if;

  update plan_participants set status = 'left', left_at = now()
   where plan_id = p_plan and user_id = v_user;

  -- Only a plaza that was actually given up is anybody's to have. Someone
  -- leaving the waitlist used to promote the next person past the capacity.
  if v_status = 'joined'
     and exists (select 1 from plans where id = p_plan and starts_at > now()) then
    select user_id into v_promoted from plan_participants
     where plan_id = p_plan and status = 'waitlist' order by joined_at limit 1;
    if v_promoted is not null then
      update plan_participants set status = 'joined'
       where plan_id = p_plan and user_id = v_promoted;
    end if;
  end if;

  return 'safety_left';
end;
$$;

-- ── 2 and 6. the weekly plan ────────────────────────────────────────────────
/*
 * The occurrence after this one, or null if the series already has a future.
 *
 * The week is added to the clock on the wall in Madrid, not to the instant:
 * "todas las semanas a las 19:30" has to survive the last Sunday of March.
 * Counted from the original each time rather than step by step, so an hour that
 * does not exist one night cannot shift every week after it.
 */
create function private.next_weekly_occurrence(p_plan uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_plan   plans%rowtype;
  v_series uuid;
  v_next   timestamptz;
  v_weeks  int := 1;
  v_id     uuid;
begin
  select * into v_plan from plans where id = p_plan for update;
  if not found then return null; end if;
  v_series := coalesce(v_plan.series_id, v_plan.id);

  -- Catch up if the host has been away for a few weeks.
  loop
    v_next := ((v_plan.starts_at at time zone 'Europe/Madrid') + v_weeks * interval '7 days')
              at time zone 'Europe/Madrid';
    exit when v_next > now();
    v_weeks := v_weeks + 1;
  end loop;

  if not exists (
    select 1 from plans
     where coalesce(series_id, id) = v_series and id <> v_plan.id and starts_at > now()
       and status <> 'cancelled'
  ) then
    insert into plans (host_id, sport, title, starts_at, duration_min, venue_id,
                       meeting_note, distrito, level_min, level_max, level_display,
                       capacity, third_half, third_half_venue_id, audience,
                       min_plans_required, recurring_rule, series_id)
    values (v_plan.host_id, v_plan.sport, v_plan.title, v_next, v_plan.duration_min,
            v_plan.venue_id, v_plan.meeting_note, v_plan.distrito, v_plan.level_min,
            v_plan.level_max, v_plan.level_display, v_plan.capacity, v_plan.third_half,
            v_plan.third_half_venue_id, v_plan.audience, v_plan.min_plans_required,
            'weekly', v_series)
    returning id into v_id;
  end if;

  -- The occurrence that is over stops being the recurring one, so the series
  -- never sprouts two futures.
  update plans set recurring_rule = null, series_id = v_series where id = v_plan.id;
  return v_id;
end;
$$;

create or replace function materialise_my_recurring() returns int
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_made int := 0;
begin
  if auth.uid() is null or viewer_is_suspended() then return 0; end if;

  for v_plan in
    select id from plans
     where host_id = auth.uid() and recurring_rule = 'weekly'
       and status <> 'cancelled' and starts_at <= now()
  loop
    if private.next_weekly_occurrence(v_plan) is not null then v_made := v_made + 1; end if;
  end loop;

  return v_made;
end;
$$;

/*
 * Cancelling, and what it means for a plan that repeats.
 *
 * The host is asked, because both answers are common and guessing wrong is
 * expensive either way: rain cancels one Sunday, a knee cancels the pachanga.
 * With `p_stop_series = false` next week's occurrence is created at once, so
 * the group can see it rather than being told it will appear.
 *
 * The default keeps the old two-argument call working and meaning what it did.
 * Dropped rather than replaced: two overloads that both match a call with two
 * arguments is an ambiguity PostgREST refuses to resolve.
 */
drop function cancel_plan(uuid, text);
create function cancel_plan(p_plan uuid, p_reason text, p_stop_series boolean default true)
  returns void
language plpgsql security definer set search_path = public as $$
declare v_plan plans%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select * into v_plan from plans where id = p_plan for update;
  if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
  if v_plan.host_id is distinct from auth.uid() then
    raise exception 'not_host' using errcode = '42501';
  end if;
  if v_plan.status = 'cancelled' then return; end if;
  -- Until the end rather than the start: a storm ten minutes in is a reason,
  -- and it should cost nobody a falta. Afterwards it would erase who came.
  if v_plan.starts_at + make_interval(mins => v_plan.duration_min) <= now() then
    raise exception 'plan_finished' using errcode = '42501';
  end if;

  update plans set status = 'cancelled', cancelled_reason = btrim(p_reason) where id = p_plan;

  if v_plan.recurring_rule = 'weekly' and not p_stop_series and not viewer_is_suspended() then
    perform private.next_weekly_occurrence(p_plan);
  end if;
end;
$$;

-- ── 3. what suspended means ─────────────────────────────────────────────────
drop policy messages_insert_own on messages;
create policy messages_insert_own on messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not (select viewer_is_suspended())
    and can_use_chat(plan_id)
    and chat_is_open(plan_id)
  );

drop policy venues_insert on venues;
create policy venues_insert on venues for insert to authenticated
  with check (created_by = (select auth.uid()) and is_public and not (select viewer_is_suspended()));

-- `solo mujeres` creation was gated in the server action only (decision 14),
-- and the app is not the API surface (decision 70). It is here now too.
drop policy plans_insert_own on plans;
create policy plans_insert_own on plans for insert to authenticated
  with check (
    host_id = (select auth.uid())
    and starts_at > now()
    and not (select viewer_is_suspended())
    and (audience = 'todos' or (select viewer_is_mujer()))
  );

-- USING sees the plan as it was: one that has started matches nothing.
drop policy plans_update_host on plans;
create policy plans_update_host on plans for update to authenticated
  using (
    host_id = (select auth.uid())
    and starts_at > now()
    and not (select viewer_is_suspended())
  )
  with check (
    host_id = (select auth.uid())
    and starts_at > now()
    and (audience = 'todos' or (select viewer_is_mujer()))
  );

/*
 * Suspending somebody takes them out of what is coming.
 *
 * Until now their upcoming plans vanished from the app for the people signed
 * up to them — the card needs a host and the host was gone — so a group would
 * have turned up to meet somebody removed for how they treat people. The plans
 * are cancelled with a reason, exactly as when an account is deleted (0007),
 * and their own plazas go to whoever was waiting. Lifting the suspension does
 * not bring the plans back: a cancelled plan stays cancelled (0002).
 *
 * The rest is the live definition from 0005, verbatim.
 */
create or replace function moderate(
  p_action text,
  p_reason text,
  p_user   uuid default null,
  p_plan   uuid default null,
  p_report uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_shared uuid;
begin
  if not is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  case p_action
    when 'suspend_user'   then
      update profiles set is_suspended = true  where id = p_user;
      update plans
         set status = 'cancelled', cancelled_reason = 'Quien lo organizaba ya no está en Dorsal.'
       where host_id = p_user and starts_at > now() and status <> 'cancelled';
      for v_shared in
        select pp.plan_id from plan_participants pp join plans p on p.id = pp.plan_id
         where pp.user_id = p_user and pp.status in ('joined','waitlist') and p.starts_at > now()
      loop
        update plan_participants set status = 'left', left_at = now()
         where plan_id = v_shared and user_id = p_user;
        perform private.fill_from_waitlist(v_shared);
      end loop;
    when 'unsuspend_user' then update profiles set is_suspended = false where id = p_user;
    when 'remove_plan'    then
      update plans set status = 'cancelled', cancelled_reason = btrim(p_reason) where id = p_plan;
    when 'approve_selfie' then
      update verifications
         set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid(), selfie_path = null
       where user_id = p_user and kind = 'selfie';
    when 'reject_selfie'  then
      update verifications
         set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid(),
             reject_reason = btrim(p_reason), selfie_path = null
       where user_id = p_user and kind = 'selfie';
    when 'dismiss_report' then
      update reports set status = 'dismissed', resolution = btrim(p_reason),
                         resolved_at = now(), resolved_by = auth.uid()
       where id = p_report;
    when 'action_report'  then
      update reports set status = 'actioned', resolution = btrim(p_reason),
                         resolved_at = now(), resolved_by = auth.uid()
       where id = p_report;
    else raise exception 'unknown_action' using errcode = '22023';
  end case;

  insert into moderation_actions (admin_id, action, subject_user, subject_plan, report_id, reason)
       values (auth.uid(), p_action, p_user, p_plan, p_report, btrim(p_reason));
end;
$$;

-- A suspended host's plan is not shown to strangers, and neither is an example
-- nobody can join (0013): a share link that ends in a refusal is a broken one.
create or replace function public_plan_preview(p_plan uuid)
  returns table (
    id uuid,
    sport sport_key,
    starts_at timestamptz,
    duration_min int,
    distrito text,
    level_display text,
    capacity int,
    joined_count int,
    third_half third_half,
    venue_name text,
    host_name text
  )
language sql stable security definer set search_path = public as $$
  select p.id, p.sport, p.starts_at, p.duration_min, p.distrito, p.level_display,
         p.capacity, p.joined_count, p.third_half,
         v.name, h.display_name
    from plans p
    left join venues v on v.id = p.venue_id
    left join profiles h on h.id = p.host_id
   where p.id = p_plan
     and p.audience = 'todos'
     and p.status in ('open','full')
     and p.starts_at > now()
     and not p.is_seed
     and not coalesce(h.is_suspended, false);
$$;

-- "A estos les falta gente" was offering examples: always short of people,
-- always soon, and impossible to join.
create or replace function plans_needing_people(p_within_hours int default 48)
  returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id
    from plans p
    join user_sports us on us.user_id = auth.uid() and us.sport = p.sport
   where auth.uid() is not null
     and p.status = 'open'
     and not p.is_seed
     and p.starts_at > now()
     and p.starts_at < now() + make_interval(hours => p_within_hours)
     and p.joined_count < ceil(p.capacity * 0.6)
     and p.host_id <> auth.uid()
     and us.level_norm between p.level_min and p.level_max
     and (p.audience = 'todos' or viewer_is_mujer())
     and not is_blocked(auth.uid(), p.host_id)
     and not exists (
       select 1 from plan_participants pp
        where pp.plan_id = p.id and pp.user_id = auth.uid()
          and pp.status in ('joined','waitlist','attended','removed')
     )
     and not exists (
       select 1 from swipes s
        where s.plan_id = p.id and s.user_id = auth.uid() and s.direction = 'right'
     )
   order by p.starts_at
   limit 10;
$$;

-- ── 5. who a plan is for is settled once somebody is in it ──────────────────
-- Both directions. To `solo_mujeres` hides the plan from a man who is going;
-- to `todos` opens to everyone a plan women joined because it was not.
create function lock_plan_audience() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from plan_participants
              where plan_id = new.id and status in ('joined','waitlist')) then
    raise exception 'audience_locked' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger plans_audience_lock before update of audience on plans
  for each row when (new.audience is distinct from old.audience)
  execute function lock_plan_audience();

-- ── put right what is already wrong ─────────────────────────────────────────
update plans set status = 'open'
 where status = 'full' and joined_count < capacity and starts_at > now();
do $$
declare v_plan uuid;
begin
  for v_plan in
    select distinct pp.plan_id from plan_participants pp join plans p on p.id = pp.plan_id
     where pp.status = 'waitlist' and p.starts_at > now()
  loop
    perform private.fill_from_waitlist(v_plan);
  end loop;
end $$;

-- Postgres hands EXECUTE on a new function to PUBLIC. See 0009.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated, service_role;
grant  execute on function public_plan_preview(uuid) to anon;
grant  execute on function has_verified_selfie(uuid) to anon;
