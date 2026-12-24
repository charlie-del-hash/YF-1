-- Demo mode (DECISIONS.md D2).
--
-- The Lucía Martín template lives in `demo.template`, a schema the API cannot
-- reach. Each demo visitor signs in anonymously and calls start_demo(), which
-- copies the template into rows that visitor owns, marked is_demo. So demo
-- visitors can approve, reject and edit everything, and nobody can change what
-- the next visitor sees. The template itself is loaded by supabase/seed.sql,
-- which is generated from lib/demo/lucia.ts.

create schema if not exists demo;
revoke all on schema demo from public, anon, authenticated;

create table demo.template (
  version integer primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table demo.template enable row level security;
revoke all on demo.template from public, anon, authenticated;

create or replace function public.start_demo(p_locale text default 'es')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t jsonb;
  v integer;
  loc text := case when p_locale = 'en' then 'en' else 'es' end;
  resolved jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'demo mode is only for anonymous demo sessions' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = uid and is_demo) then
    return; -- already started; idempotent
  end if;

  select tp.version, tp.data into v, t from demo.template tp order by tp.version desc limit 1;
  if t is null then
    raise exception 'demo template missing: load supabase/seed.sql' using errcode = 'P0002';
  end if;

  update public.profiles
     set is_demo = true,
         display_name = t -> 'profile' ->> 'display_name',
         locale = loc,
         onboarding_step = 100,
         onboarding_completed_at = now()
   where id = uid;

  -- as_of dates are stored as "days ago" so the demo never goes stale.
  select coalesce(jsonb_object_agg(
           f.key,
           (f.value - 'as_of_days_ago')
             || jsonb_build_object('as_of',
                  to_char(current_date - coalesce((f.value ->> 'as_of_days_ago')::int, 0), 'YYYY-MM-DD'))
         ), '{}'::jsonb)
    into resolved
    from jsonb_each(t -> 'passport') f;

  insert into public.financial_passports (user_id, fields)
  values (uid, resolved)
  on conflict (user_id) do update set fields = excluded.fields;

  insert into public.recurring_costs (user_id, name, category, amount_cents, frequency, essential, source)
  select uid, x ->> 'name', x ->> 'category', (x ->> 'amount_cents')::bigint,
         x ->> 'frequency', (x ->> 'essential')::boolean, 'demo'
    from jsonb_array_elements(t -> 'recurring_costs') x;

  insert into public.savings_goals (user_id, kind, name, target_cents, saved_cents, monthly_contribution_cents)
  select uid, x ->> 'kind', x ->> ('name_' || loc), (x ->> 'target_cents')::bigint,
         (x ->> 'saved_cents')::bigint, (x ->> 'monthly_contribution_cents')::bigint
    from jsonb_array_elements(t -> 'goals') x;

  insert into public.connected_apps (user_id, app_key, preview_enabled)
  select uid, x ->> 'app_key', (x ->> 'preview_enabled')::boolean
    from jsonb_array_elements(t -> 'connected_apps') x
  on conflict do nothing;

  insert into public.chat_messages (user_id, sender, agent, body)
  values (uid, 'agent', 'coordinator', t -> 'welcome' ->> loc);

  insert into public.audit_log (user_id, actor, event, details)
  values (uid, 'system', 'demo.started', jsonb_build_object('template_version', v));
end;
$$;

-- Anonymous visitors hold the `authenticated` role with is_anonymous = true.
revoke execute on function public.start_demo(text) from public, anon, authenticated;
grant execute on function public.start_demo(text) to authenticated;

-- Demo users older than max_age, for the server to delete (storage objects
-- first, then the auth user, which cascades to every row). Service role only.
create or replace function public.stale_demo_users(max_age interval default interval '24 hours', max_rows integer default 50)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.is_demo
     and u.is_anonymous
     and p.created_at < now() - max_age
   order by p.created_at
   limit max_rows;
$$;
revoke execute on function public.stale_demo_users(interval, integer) from public, anon, authenticated;
grant execute on function public.stale_demo_users(interval, integer) to service_role;
