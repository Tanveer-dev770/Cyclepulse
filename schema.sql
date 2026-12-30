-- ============================================================================
-- CyclePulse — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Paste this entire script into the Supabase SQL Editor and click "Run".
-- ============================================================================

-- Enable UUID generation extension (already enabled by default in Supabase)
create extension if not exists "pgcrypto";

-- 1. PROFILES TABLE
-- Stores user metadata, factory/department, role ('user' | 'admin'), and status.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  factory_name text default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

-- 2. CYCLEPULSE RECORDS TABLE
-- Stores per-user active workspaces (is_archived = false) and user-saved archives (is_archived = true).
create table if not exists public.cyclepulse_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  module_type text not null check (module_type in ('smv', 'line_balancing', 'layout', 'downtime', 'vsm')),
  title text not null,
  data_json jsonb not null default '{}'::jsonb,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cyclepulse_records_user_module
  on public.cyclepulse_records (user_id, module_type, is_archived);

-- 3. HISTORY TEMPLATES TABLE
-- Global read-only reference datasets (ST-100 Boots JS, Sandal NH 900 JR, Line No. 04, etc.)
create table if not exists public.history_templates (
  id uuid primary key default gen_random_uuid(),
  module_type text not null check (module_type in ('smv', 'line_balancing', 'layout', 'downtime', 'vsm')),
  title text not null,
  data_json jsonb not null default '{}'::jsonb,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- Security-definer admin check prevents infinite recursion inside profiles RLS policies
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and status = 'active'
  );
$$;

-- Automatically update updated_at on cyclepulse_records edits
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_cyclepulse_records_updated_at on public.cyclepulse_records;
create trigger trg_cyclepulse_records_updated_at
  before update on public.cyclepulse_records
  for each row
  execute function public.set_updated_at();

-- Automatically create a profile row whenever a new user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, factory_name, role, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'factory_name', ''),
    'user',
    'active'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email,
        factory_name = excluded.factory_name;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.cyclepulse_records enable row level security;
alter table public.history_templates enable row level security;

-- PROFILES POLICIES
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'user' and status = 'active');

drop policy if exists "Users can update own non-privileged profile" on public.profiles;
create policy "Users can update own non-privileged profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and status = (select p.status from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete any profile" on public.profiles;
create policy "Admins can delete any profile"
  on public.profiles for delete
  using (public.is_admin());

-- CYCLEPULSE_RECORDS POLICIES
drop policy if exists "Users read own records or admin reads all" on public.cyclepulse_records;
create policy "Users read own records or admin reads all"
  on public.cyclepulse_records for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own records" on public.cyclepulse_records;
create policy "Users insert own records"
  on public.cyclepulse_records for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own records" on public.cyclepulse_records;
create policy "Users update own records"
  on public.cyclepulse_records for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own records or admin deletes" on public.cyclepulse_records;
create policy "Users delete own records or admin deletes"
  on public.cyclepulse_records for delete
  using (auth.uid() = user_id or public.is_admin());

-- HISTORY_TEMPLATES POLICIES
drop policy if exists "Authenticated users read visible templates or admin reads all" on public.history_templates;
create policy "Authenticated users read visible templates or admin reads all"
  on public.history_templates for select
  using (
    (auth.role() = 'authenticated' and is_visible = true)
    or public.is_admin()
  );

drop policy if exists "Admins manage history templates" on public.history_templates;
create policy "Admins manage history templates"
  on public.history_templates for all
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- HOW TO PROMOTE YOUR FIRST ADMIN USER:
-- 1. Sign up normally via login.html (or Supabase Dashboard -> Authentication).
-- 2. Run this SQL replacing the email with your admin email:
--    update public.profiles set role = 'admin' where email = 'admin@cyclepulse.app';
-- ============================================================================
