-- Housekeeping the server needs with the service role only (DECISIONS.md D35):
-- shared rate-limit counters, so a limit holds across every server instance,
-- and a short log of server errors, shown on /admin because Vercel's Hobby
-- plan keeps logs for an hour.
--
-- Both tables live in their own schema, which the Data API doesn't expose and
-- the API roles can't use. The server reaches them only through the functions
-- below, and only service_role may execute those.

create schema if not exists ops;
revoke all on schema ops from public, anon, authenticated;
grant usage on schema ops to service_role;

-- --------------------------------------------------------------- rate limits
-- One fixed window per key (a salted IP hash, a user id or an email).
create table if not exists ops.rate_limits (
  key text primary key check (char_length(key) <= 200),
  window_start timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table ops.rate_limits enable row level security;

-- Counts one hit for `p_key` and returns the hits in the current window and
-- when it ends. Atomic: concurrent hits on one key serialise on its row.
create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer)
returns table (total integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval;
begin
  if p_key is null or char_length(p_key) > 200 or p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'rate_limit_hit: invalid arguments';
  end if;
  v_window := make_interval(secs => p_window_seconds);
  return query
    insert into ops.rate_limits as r (key, window_start, hits)
    values (p_key, v_now, 1)
    on conflict (key) do update
      set window_start = case when r.window_start + v_window <= v_now then v_now else r.window_start end,
          hits = case when r.window_start + v_window <= v_now then 1 else r.hits + 1 end
    returning r.hits, r.window_start + v_window;
end;
$$;
revoke execute on function public.rate_limit_hit(text, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer) to service_role;

-- ---------------------------------------------------------------- app errors
create table if not exists ops.app_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (char_length(kind) <= 40),
  path text check (char_length(path) <= 300),
  message text not null check (char_length(message) <= 1000),
  digest text check (char_length(digest) <= 100)
);
alter table ops.app_errors enable row level security;
create index if not exists app_errors_created_idx on ops.app_errors (created_at desc);

-- The path is kept without its query string: sign-in links carry codes there.
create or replace function public.log_app_error(p_kind text, p_path text, p_message text, p_digest text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into ops.app_errors (kind, path, message, digest)
  values (
    left(coalesce(nullif(p_kind, ''), 'unknown'), 40),
    left(nullif(split_part(coalesce(p_path, ''), '?', 1), ''), 300),
    left(coalesce(nullif(p_message, ''), '(no message)'), 1000),
    left(p_digest, 100)
  );
$$;
revoke execute on function public.log_app_error(text, text, text, text) from public, anon, authenticated;
grant execute on function public.log_app_error(text, text, text, text) to service_role;

create or replace function public.recent_app_errors(p_limit integer default 20)
returns table (id bigint, created_at timestamptz, kind text, path text, message text, digest text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.created_at, e.kind, e.path, e.message, e.digest
    from ops.app_errors e
   order by e.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
revoke execute on function public.recent_app_errors(integer) from public, anon, authenticated;
grant execute on function public.recent_app_errors(integer) to service_role;

-- ----------------------------------------------------------------- clean-up
-- Called by the daily cron: expired counters (no window is longer than a
-- day) and errors older than 30 days.
create or replace function public.ops_sweep()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits integer;
  v_errors integer;
begin
  delete from ops.rate_limits where window_start < now() - interval '2 days';
  get diagnostics v_limits = row_count;
  delete from ops.app_errors where created_at < now() - interval '30 days';
  get diagnostics v_errors = row_count;
  return jsonb_build_object('rate_limits', v_limits, 'app_errors', v_errors);
end;
$$;
revoke execute on function public.ops_sweep() from public, anon, authenticated;
grant execute on function public.ops_sweep() to service_role;
