-- Borgio core schema.
--
-- Rules this file follows (DECISIONS.md D3–D5):
--   * RLS is enabled on every table in the same statement block that creates it.
--   * A user can only ever read their own rows; admins can read everything.
--   * Agent state (missions, steps, tasks, approvals, audit log) is read-only to
--     users. It is written by the server-side engine with the service role, so
--     the audit log is something a user cannot forge or erase.
--   * Table privileges are revoked from the API roles and granted back column by
--     column, because an own-row policy says *whose* row may be written, not
--     *which columns*.
--   * Money is stored as integer cents (bigint). Never floats.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user, created by trigger on sign-up.
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  locale text not null default 'es' check (locale in ('es', 'en')),
  role text not null default 'user' check (role in ('user', 'admin')),
  is_demo boolean not null default false,
  agents_paused boolean not null default false,
  -- { "<agentId>": { "<capability>": false } } — absent means allowed.
  agent_permissions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(agent_permissions) = 'object'),
  onboarding_step integer not null default 0 check (onboarding_step between 0 and 100),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- is_admin() is security definer so policies can call it without recursing
-- through the profiles policy.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- New auth user -> profile row. Anonymous (demo) users get one too;
-- start_demo() marks it as a demo profile.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(split_part(coalesce(new.email, ''), '@', 1), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- financial_passports: one per user. `fields` maps a field path to
--   { value, source, as_of, confidence }.
-- ---------------------------------------------------------------------------

create table public.financial_passports (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  fields jsonb not null default '{}'::jsonb check (jsonb_typeof(fields) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.financial_passports enable row level security;

create trigger financial_passports_updated_at before update on public.financial_passports
  for each row execute function public.set_updated_at();

create policy passports_select on public.financial_passports
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy passports_insert_own on public.financial_passports
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy passports_update_own on public.financial_passports
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Provenance guard (D4). Only the server (service role) may mark a field as
-- document- or bank-verified. Without this, anyone could send a broker a
-- summary that says "bank-verified" about numbers they typed themselves.
create or replace function public.guard_passport_provenance()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  allowed_confidence constant text[] := array['self_reported', 'document_verified', 'bank_verified'];
begin
  for k, v in select * from jsonb_each(new.fields) loop
    if jsonb_typeof(v) <> 'object'
       or not (v ? 'value')
       or not ((v ->> 'confidence') = any (allowed_confidence)) then
      raise exception 'passport field % is malformed', k using errcode = '22023';
    end if;
  end loop;

  if current_user in ('authenticated', 'anon') then
    for k, v in select * from jsonb_each(new.fields) loop
      if (v ->> 'confidence') <> 'self_reported'
         and (tg_op = 'INSERT' or (old.fields -> k) is distinct from v) then
        raise exception 'only Borgio can mark passport field % as verified', k
          using errcode = '42501';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create trigger financial_passports_provenance
  before insert or update on public.financial_passports
  for each row execute function public.guard_passport_provenance();

-- ---------------------------------------------------------------------------
-- documents: metadata for files in the private `documents` storage bucket.
-- ---------------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  doc_type text not null check (doc_type in (
    'payslip', 'tax_return', 'work_history', 'bank_statement',
    'id_document', 'employment_contract', 'other'
  )),
  file_name text not null check (char_length(file_name) between 1 and 200),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  linked_field text,
  created_at timestamptz not null default now(),
  -- The object must live in the uploader's own folder.
  constraint documents_path_owner check (split_part(storage_path, '/', 1) = user_id::text)
);
alter table public.documents enable row level security;
create index documents_user_idx on public.documents (user_id, created_at desc);

create policy documents_select on public.documents
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy documents_insert_own on public.documents
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy documents_delete_own on public.documents
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Agent state. Read-only to users; written by the engine (service role).
-- ---------------------------------------------------------------------------

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'mortgage_ready_90', 'home_affordability', 'deposit_needed', 'mortgage_readiness',
    'cut_spending', 'emergency_fund', 'document_collection', 'share_passport'
  )),
  status text not null default 'running' check (status in (
    'running', 'waiting_approval', 'blocked', 'completed', 'failed', 'cancelled'
  )),
  inputs jsonb not null default '{}'::jsonb,
  result jsonb,
  source text not null default 'mission_control' check (source in ('chat', 'mission_control', 'onboarding', 'whatsapp')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.missions enable row level security;
create index missions_user_idx on public.missions (user_id, created_at desc);
create trigger missions_updated_at before update on public.missions
  for each row execute function public.set_updated_at();

create policy missions_select on public.missions
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create table public.mission_steps (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  idx integer not null check (idx >= 0),
  key text not null,
  agent text not null check (agent in (
    'coordinator', 'passport', 'mortgage', 'savings', 'investment', 'insurance', 'documents'
  )),
  kind text not null check (kind in ('gather', 'compute', 'analyse', 'plan', 'approval', 'message', 'request')),
  status text not null default 'pending' check (status in (
    'pending', 'running', 'done', 'waiting_approval', 'approved', 'rejected', 'blocked', 'skipped', 'failed'
  )),
  output jsonb,
  evidence jsonb not null default '[]'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  unique (mission_id, idx)
);
alter table public.mission_steps enable row level security;
create index mission_steps_user_idx on public.mission_steps (user_id);

create policy mission_steps_select on public.mission_steps
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create table public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agent text not null,
  mission_id uuid references public.missions (id) on delete cascade,
  step_id uuid references public.mission_steps (id) on delete cascade,
  title_key text not null,
  params jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'in_progress', 'waiting', 'done', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.agent_tasks enable row level security;
create index agent_tasks_user_idx on public.agent_tasks (user_id, updated_at desc);
create unique index agent_tasks_step_uq on public.agent_tasks (step_id) where step_id is not null;
create trigger agent_tasks_updated_at before update on public.agent_tasks
  for each row execute function public.set_updated_at();

create policy agent_tasks_select on public.agent_tasks
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mission_id uuid references public.missions (id) on delete cascade,
  step_id uuid references public.mission_steps (id) on delete cascade,
  agent text not null,
  action text not null check (action in (
    'activate_plan', 'apply_spending_cuts', 'commit_savings_plan',
    'share_passport_with_broker', 'request_documents'
  )),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired')),
  decided_at timestamptz,
  decided_via text check (decided_via in ('mission_control', 'chat', 'whatsapp')),
  created_at timestamptz not null default now(),
  constraint approvals_decision_consistent check (
    (status = 'pending' and decided_at is null) or (status <> 'pending' and decided_at is not null)
  )
);
alter table public.approvals enable row level security;
create index approvals_user_idx on public.approvals (user_id, status, created_at desc);

create policy approvals_select on public.approvals
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Append-only. Nobody updates or deletes audit rows; they go only when the
-- whole account is deleted (GDPR erasure), by cascade.
create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor text not null check (actor in ('user', 'agent', 'system')),
  agent text,
  event text not null,
  entity_type text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
create index audit_log_user_idx on public.audit_log (user_id, created_at desc);

create policy audit_select on public.audit_log
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
create trigger audit_log_no_update before update on public.audit_log
  for each row execute function public.audit_log_immutable();

-- ---------------------------------------------------------------------------
-- User-owned domain tables.
-- ---------------------------------------------------------------------------

create table public.connected_apps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  app_key text not null check (app_key ~ '^[a-z0-9_]{2,40}$'),
  -- A preview flag only. No app is ever actually connected in v1 (D-Phase2).
  preview_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, app_key)
);
alter table public.connected_apps enable row level security;
create trigger connected_apps_updated_at before update on public.connected_apps
  for each row execute function public.set_updated_at();

create policy connected_apps_select on public.connected_apps
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy connected_apps_insert_own on public.connected_apps
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy connected_apps_update_own on public.connected_apps
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null default 'custom' check (kind in ('emergency_fund', 'home_deposit', 'custom')),
  name text not null check (char_length(name) between 1 and 80),
  target_cents bigint not null check (target_cents > 0 and target_cents <= 100000000000),
  saved_cents bigint not null default 0 check (saved_cents >= 0 and saved_cents <= 100000000000),
  monthly_contribution_cents bigint not null default 0 check (monthly_contribution_cents >= 0),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.savings_goals enable row level security;
create index savings_goals_user_idx on public.savings_goals (user_id);
create trigger savings_goals_updated_at before update on public.savings_goals
  for each row execute function public.set_updated_at();

create policy savings_goals_select on public.savings_goals
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy savings_goals_insert_own on public.savings_goals
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy savings_goals_update_own on public.savings_goals
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy savings_goals_delete_own on public.savings_goals
  for delete to authenticated using (user_id = (select auth.uid()));

create table public.recurring_costs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category text not null check (category in (
    'streaming', 'music', 'software', 'gym', 'telecom', 'utilities',
    'insurance', 'transport', 'delivery', 'shopping', 'loan', 'other'
  )),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 1000000000),
  frequency text not null default 'monthly' check (frequency in ('monthly', 'yearly')),
  essential boolean not null default false,
  status text not null default 'active' check (status in ('active', 'to_cancel', 'cancelled')),
  source text not null default 'self_reported' check (source in ('self_reported', 'demo', 'bank')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.recurring_costs enable row level security;
create index recurring_costs_user_idx on public.recurring_costs (user_id);
create trigger recurring_costs_updated_at before update on public.recurring_costs
  for each row execute function public.set_updated_at();

create policy recurring_costs_select on public.recurring_costs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy recurring_costs_insert_own on public.recurring_costs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy recurring_costs_update_own on public.recurring_costs
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy recurring_costs_delete_own on public.recurring_costs
  for delete to authenticated using (user_id = (select auth.uid()));

-- Users write only their own messages. Agent messages come from the engine.
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  sender text not null check (sender in ('user', 'agent', 'system')),
  agent text,
  body text not null default '' check (char_length(body) <= 4000),
  card jsonb,
  mission_id uuid references public.missions (id) on delete set null,
  channel text not null default 'in_app' check (channel in ('in_app', 'whatsapp')),
  created_at timestamptz not null default now()
);
alter table public.chat_messages enable row level security;
create index chat_messages_user_idx on public.chat_messages (user_id, created_at);

create policy chat_messages_select on public.chat_messages
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy chat_messages_insert_own on public.chat_messages
  for insert to authenticated
  with check (user_id = (select auth.uid()) and sender = 'user' and card is null and agent is null);

-- Waitlist: no policies for API roles at all. Inserted only by the
-- rate-limited /api/waitlist route with the service role; read by admins.
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  locale text not null default 'es' check (locale in ('es', 'en')),
  source text not null default 'landing' check (char_length(source) <= 40),
  ip_hash text,
  created_at timestamptz not null default now()
);
create unique index waitlist_email_uq on public.waitlist (lower(email));
alter table public.waitlist enable row level security;

create policy waitlist_admin_select on public.waitlist
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Privileges (D5). Start from nothing for the API roles, grant back exactly
-- what the app uses. service_role keeps full access (it bypasses RLS anyway).
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on all tables in schema public to authenticated;

grant update (display_name, locale, agents_paused, agent_permissions,
              onboarding_step, onboarding_completed_at)
  on public.profiles to authenticated;

grant insert (user_id, fields), update (fields)
  on public.financial_passports to authenticated;

grant insert (user_id, doc_type, file_name, storage_path, mime_type, size_bytes, linked_field),
      delete
  on public.documents to authenticated;

grant insert (user_id, app_key, preview_enabled), update (preview_enabled)
  on public.connected_apps to authenticated;

grant insert (user_id, kind, name, target_cents, saved_cents, monthly_contribution_cents, target_date),
      update (name, target_cents, saved_cents, monthly_contribution_cents, target_date),
      delete
  on public.savings_goals to authenticated;

grant insert (user_id, name, category, amount_cents, frequency, essential, status),
      update (name, category, amount_cents, frequency, essential, status),
      delete
  on public.recurring_costs to authenticated;

grant insert (user_id, sender, body, channel)
  on public.chat_messages to authenticated;

-- Functions: Postgres grants EXECUTE to PUBLIC by default, and anon inherits
-- PUBLIC. Revoke everything and grant back on purpose.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- Realtime: the activity feed listens for new audit rows. Realtime applies
-- the same RLS as a select, so each user only receives their own events.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.audit_log;
  end if;
end;
$$;
