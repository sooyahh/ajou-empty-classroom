-- Supabase Schema for Ajou Empty Classroom Community Reports & Club Schedules
-- Run this SQL in Supabase Dashboard -> SQL Editor, then set:
--   VITE_SUPABASE_URL=https://<your-project>.supabase.co
--   VITE_SUPABASE_ANON_KEY=<your-anon-key>
--
-- This script is idempotent: it can be re-run on an existing project to apply
-- the hardened permission model below.
--
-- Security model (anonymous clients, no login):
--   * Anyone can read reports/schedules through the live_reports_public /
--     community_schedules_public views, but the raw owner tokens
--     (reporter_token / creator_token) are NEVER readable by anon clients.
--     Only a SHA-256 hash is exposed so a browser can recognise its own rows.
--   * Anyone can insert, but server-controlled columns (upvotes, created_at)
--     cannot be set by the client, and values are range/length checked.
--   * There is NO direct UPDATE/DELETE access. Mutations go through
--     SECURITY DEFINER RPC functions:
--       - upvote_live_report(p_id)               : +1 only, active reports only
--       - delete_live_report(p_id, p_token)      : owner token must match
--       - delete_community_schedule(p_id, p_token): owner token must match

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.live_reports (
  id text primary key,
  room_id text not null,
  report_type text not null check (report_type in ('IN_USE', 'LOCKED')),
  reason text not null default '',
  date text not null,
  start_min integer not null,
  end_min integer not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  upvotes integer not null default 1,
  reporter_token text not null
);

create index if not exists idx_live_reports_date_expires
  on public.live_reports (date, expires_at);

create table if not exists public.community_schedules (
  id text primary key,
  room_id text not null,
  room_snapshot jsonb not null,
  category text not null check (category in ('CLUB', 'MAKEUP', 'SEMINAR')),
  organization text not null,
  title text not null,
  scope text not null check (scope in ('ONCE', 'WEEKLY')),
  date text,
  day text,
  start_min integer not null,
  end_min integer not null,
  created_at timestamptz not null default now(),
  creator_token text not null,
  confirmations integer not null default 1,
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED'))
);

create index if not exists idx_community_schedules_room
  on public.community_schedules (room_id);


-- ---------------------------------------------------------------------------
-- Value constraints (NOT VALID: enforced for new rows without failing on
-- legacy rows that may already exist)
-- ---------------------------------------------------------------------------

do $$
begin
  alter table public.community_schedules
    add column if not exists confirmations integer not null default 1;

  alter table public.community_schedules
    add column if not exists status text not null default 'PENDING'
      check (status in ('PENDING', 'APPROVED'));

  if not exists (select 1 from pg_constraint where conname = 'live_reports_values_chk') then
    alter table public.live_reports add constraint live_reports_values_chk check (
      char_length(id) between 1 and 64
      and char_length(room_id) between 1 and 64
      and char_length(reason) <= 100
      and date ~ '^\d{4}-\d{2}-\d{2}$'
      and start_min between 0 and 1440
      and end_min between 0 and 1440
      and start_min < end_min
      and upvotes >= 1
      and char_length(reporter_token) between 16 and 128
    ) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'community_schedules_values_chk') then
    alter table public.community_schedules add constraint community_schedules_values_chk check (
      char_length(id) between 1 and 64
      and char_length(room_id) between 1 and 64
      and char_length(organization) between 1 and 40
      and char_length(title) between 1 and 50
      and pg_column_size(room_snapshot) <= 4096
      and start_min between 0 and 1440
      and end_min between 0 and 1440
      and start_min < end_min
      and (
        (scope = 'ONCE' and date ~ '^\d{4}-\d{2}-\d{2}$')
        or (scope = 'WEEKLY' and day in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'))
      )
      and char_length(creator_token) between 16 and 128
    ) not valid;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Public read views: expose a hex SHA-256 hash of the owner token instead of
-- the token itself. The client hashes its own token the same way to detect
-- "my" rows. These views intentionally run with the owner's privileges
-- (security_invoker = false) because anon has no SELECT on the base tables.
-- ---------------------------------------------------------------------------

create or replace view public.live_reports_public
with (security_invoker = false) as
select
  id, room_id, report_type, reason, date, start_min, end_min,
  created_at, expires_at, upvotes,
  encode(sha256(convert_to(reporter_token, 'UTF8')), 'hex') as reporter_token_hash
from public.live_reports;

create or replace view public.community_schedules_public
with (security_invoker = false) as
select
  id, room_id, room_snapshot, category, organization, title, scope,
  date, day, start_min, end_min, created_at, confirmations, status,
  encode(sha256(convert_to(creator_token, 'UTF8')), 'hex') as creator_token_hash
from public.community_schedules;

-- ---------------------------------------------------------------------------
-- Privileges: anon can only read the public views and insert allowed columns.
-- Raw tokens, upvotes/created_at writes and direct UPDATE/DELETE are blocked.
-- ---------------------------------------------------------------------------

revoke all on public.live_reports from anon, authenticated;
revoke all on public.community_schedules from anon, authenticated;
revoke all on public.live_reports_public from anon, authenticated;
revoke all on public.community_schedules_public from anon, authenticated;

grant select on public.live_reports_public to anon, authenticated;
grant select on public.community_schedules_public to anon, authenticated;

grant insert (
  id, room_id, report_type, reason, date, start_min, end_min,
  expires_at, reporter_token
) on public.live_reports to anon, authenticated;

grant insert (
  id, room_id, room_snapshot, category, organization, title, scope,
  date, day, start_min, end_min, creator_token
) on public.community_schedules to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.live_reports enable row level security;
alter table public.community_schedules enable row level security;

-- Remove the old permissive MVP policies.
drop policy if exists "Anyone can read live reports" on public.live_reports;
drop policy if exists "Anyone can insert live reports" on public.live_reports;
drop policy if exists "Anyone can update live report upvotes" on public.live_reports;
drop policy if exists "Anyone can delete live reports" on public.live_reports;
drop policy if exists "Anyone can read community schedules" on public.community_schedules;
drop policy if exists "Anyone can insert community schedules" on public.community_schedules;
drop policy if exists "Anyone can delete community schedules" on public.community_schedules;

drop policy if exists "Public insert live reports" on public.live_reports;
drop policy if exists "Public insert community schedules" on public.community_schedules;

-- Reads go through the *_public views (owner privileges), so no SELECT
-- policy is needed for anon on the base tables.

-- Reports must expire in the future and within 3 hours (UI max is 2 hours).
create policy "Public insert live reports"
  on public.live_reports for insert
  to anon, authenticated
  with check (
    expires_at > now()
    and expires_at <= now() + interval '3 hours'
  );

create policy "Public insert community schedules"
  on public.community_schedules for insert
  to anon, authenticated
  with check (true);

-- No UPDATE or DELETE policies: direct mutation is denied for anon clients.

-- ---------------------------------------------------------------------------
-- RPC functions (SECURITY DEFINER, fixed search_path)
-- ---------------------------------------------------------------------------

create or replace function public.upvote_live_report(p_id text)
returns integer
language sql
security definer
set search_path = public
as $$
  update public.live_reports
     set upvotes = upvotes + 1
   where id = p_id
     and expires_at > now()
  returning upvotes;
$$;

create or replace function public.delete_live_report(p_id text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if p_token is null or char_length(p_token) < 16 then
    return false;
  end if;
  delete from public.live_reports
   where id = p_id
     and reporter_token = p_token;
  get diagnostics deleted_count = row_count;
  return deleted_count > 0;
end;
$$;

create or replace function public.delete_community_schedule(p_id text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if p_token is null or char_length(p_token) < 16 then
    return false;
  end if;
  delete from public.community_schedules
   where id = p_id
     and creator_token = p_token;
  get diagnostics deleted_count = row_count;
  return deleted_count > 0;
end;
$$;

create or replace function public.confirm_community_schedule(p_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count integer;
begin
  update public.community_schedules
     set confirmations = confirmations + 1,
         status = case when confirmations + 1 >= 2 then 'APPROVED' else 'PENDING' end
   where id = p_id
  returning confirmations into next_count;
  return next_count;
end;
$$;

revoke all on function public.upvote_live_report(text) from public;
revoke all on function public.delete_live_report(text, text) from public;
revoke all on function public.delete_community_schedule(text, text) from public;
revoke all on function public.confirm_community_schedule(text) from public;

grant execute on function public.upvote_live_report(text) to anon, authenticated;
grant execute on function public.delete_live_report(text, text) to anon, authenticated;
grant execute on function public.delete_community_schedule(text, text) to anon, authenticated;
grant execute on function public.confirm_community_schedule(text) to anon, authenticated;
