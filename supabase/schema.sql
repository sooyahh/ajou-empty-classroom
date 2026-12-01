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
  creator_user_id uuid,
  confirmations integer not null default 1,
  status text not null default 'PENDING',
  verification_method text not null default 'PEER_CONFIRM',
  proof_summary text not null default '',
  report_count integer not null default 0,
  expires_at timestamptz
);

create index if not exists idx_community_schedules_room
  on public.community_schedules (room_id);

create table if not exists public.community_schedule_votes (
  schedule_id text not null references public.community_schedules(id) on delete cascade,
  user_id uuid not null,
  vote_type text not null check (vote_type in ('CONFIRM', 'REPORT')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (schedule_id, user_id, vote_type)
);


-- ---------------------------------------------------------------------------
-- Value constraints (NOT VALID: enforced for new rows without failing on
-- legacy rows that may already exist)
-- ---------------------------------------------------------------------------

do $$
declare
  c_name text;
begin
  alter table public.community_schedules
    add column if not exists confirmations integer not null default 1;

  alter table public.community_schedules
    add column if not exists status text not null default 'PENDING';

  alter table public.community_schedules
    add column if not exists creator_user_id uuid;

  alter table public.community_schedules
    add column if not exists verification_method text not null default 'PEER_CONFIRM';

  alter table public.community_schedules
    add column if not exists proof_summary text not null default '';

  alter table public.community_schedules
    add column if not exists report_count integer not null default 0;

  alter table public.community_schedules
    add column if not exists expires_at timestamptz;

  for c_name in
    select conname
      from pg_constraint
     where conrelid = 'public.community_schedules'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.community_schedules drop constraint %I', c_name);
  end loop;

  alter table public.community_schedules
    add constraint community_schedules_status_chk
    check (status in ('PENDING', 'APPROVED', 'HIDDEN'));

  if not exists (select 1 from pg_constraint where conname = 'community_schedules_verification_chk') then
    alter table public.community_schedules
      add constraint community_schedules_verification_chk check (
        verification_method in ('AI_PROOF', 'PEER_CONFIRM')
        and char_length(proof_summary) <= 160
        and report_count >= 0
      ) not valid;
  end if;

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
-- Helper: verifies that caller is logged in with an @ajou.ac.kr email
-- ---------------------------------------------------------------------------

create or replace function public.is_ajou_authenticated()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select
    auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email', '')) like '%@ajou.ac.kr';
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

-- 열 순서가 바뀌면 `create or replace view`가 실패하므로 먼저 지웁니다.
-- (아래 revoke/grant가 뷰 생성 뒤에 다시 권한을 부여합니다.)
drop view if exists public.community_schedules_public;

create view public.community_schedules_public
with (security_invoker = false) as
select
  id, room_id, room_snapshot, category, organization, title, scope,
  date, day, start_min, end_min, created_at, confirmations, status,
  verification_method, proof_summary, report_count, expires_at,
  encode(sha256(convert_to(creator_token, 'UTF8')), 'hex') as creator_token_hash,
  case
    when creator_user_id is not null
      then encode(sha256(convert_to(creator_user_id::text, 'UTF8')), 'hex')
    else null
  end as creator_user_hash
from public.community_schedules
where status <> 'HIDDEN'
  and (expires_at is null or expires_at > now());

-- ---------------------------------------------------------------------------
-- Privileges: anon can only read the public views and insert live reports.
-- Community schedules are mutated exclusively via authenticated RPCs.
-- ---------------------------------------------------------------------------

revoke all on public.live_reports from anon, authenticated;
revoke all on public.community_schedules from anon, authenticated;
revoke all on public.community_schedule_votes from anon, authenticated;
revoke all on public.live_reports_public from anon, authenticated;
revoke all on public.community_schedules_public from anon, authenticated;

grant select on public.live_reports_public to anon, authenticated;
grant select on public.community_schedules_public to anon, authenticated;

grant insert (
  id, room_id, report_type, reason, date, start_min, end_min,
  expires_at, reporter_token
) on public.live_reports to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.live_reports enable row level security;
alter table public.community_schedules enable row level security;
alter table public.community_schedule_votes enable row level security;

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

-- No direct INSERT/UPDATE/DELETE policies on community_schedules or votes.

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

-- ---------------------------------------------------------------------------
-- AI 증빙 서명 검증용 비밀키 저장소 (클라이언트 접근 불가)
-- 운영자가 SQL Editor에서 한 번만 직접 넣습니다 (이 파일에는 절대 적지 않습니다):
--   insert into public.app_secrets (name, value)
--   values ('proof_signing_secret', '<Vercel PROOF_SIGNING_SECRET과 같은 값>')
--   on conflict (name) do update set value = excluded.value;
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.app_secrets (
  name text primary key,
  value text not null
);

alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- 시그니처가 바뀌므로 이전 버전(14개 인자)을 지웁니다.
drop function if exists public.submit_community_schedule(
  text, text, jsonb, text, text, text, text, text, text, integer, integer, text, text, text
);

create or replace function public.submit_community_schedule(
  p_id text,
  p_room_id text,
  p_room_snapshot jsonb,
  p_category text,
  p_organization text,
  p_title text,
  p_scope text,
  p_date text,
  p_day text,
  p_start_min integer,
  p_end_min integer,
  p_creator_token text,
  p_verification_method text default 'PEER_CONFIRM',
  p_proof_summary text default '',
  p_proof_token text default ''
)
returns table(id text, status text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_active_count integer;
  v_daily_count integer;
  v_method text := case when p_verification_method = 'AI_PROOF' then 'AI_PROOF' else 'PEER_CONFIRM' end;
  v_status text := case when p_verification_method = 'AI_PROOF' then 'APPROVED' else 'PENDING' end;
  v_expires_at timestamptz;
  v_summary text := '';
  v_secret text;
  v_canon text;
  v_exp bigint;
begin
  if not public.is_ajou_authenticated() then
    raise exception 'AJOU_AUTH_REQUIRED';
  end if;

  -- AI_PROOF는 /api/verify-schedule-proof가 발급한 서명 토큰이 있어야만 인정합니다.
  -- canonical 구성은 api/_proofToken.ts의 buildCanonical과 동일해야 합니다.
  if v_method = 'AI_PROOF' then
    v_summary := left(coalesce(p_proof_summary, ''), 160);

    if coalesce(p_proof_token, '') !~ '^\d{1,12}\.[0-9a-f]{64}$' then
      raise exception 'INVALID_PROOF_TOKEN';
    end if;

    select value into v_secret from public.app_secrets where name = 'proof_signing_secret';
    if v_secret is null or v_secret = '' then
      raise exception 'PROOF_SECRET_MISSING';
    end if;

    v_exp := split_part(p_proof_token, '.', 1)::bigint;
    if v_exp <= extract(epoch from now()) then
      raise exception 'INVALID_PROOF_TOKEN';
    end if;

    v_canon := concat_ws(
      chr(31),
      v_uid::text,
      coalesce(p_room_id, ''),
      coalesce(p_scope, ''),
      coalesce(case when p_scope = 'ONCE' then p_date else p_day end, ''),
      coalesce(p_start_min::text, ''),
      coalesce(p_end_min::text, ''),
      trim(coalesce(p_organization, '')),
      trim(coalesce(p_title, '')),
      v_summary,
      v_exp::text
    );

    if encode(extensions.hmac(v_canon, v_secret, 'sha256'), 'hex')
       <> split_part(p_proof_token, '.', 2) then
      raise exception 'INVALID_PROOF_TOKEN';
    end if;
  end if;

  select count(*) into v_active_count
    from public.community_schedules cs
   where cs.creator_user_id = v_uid
     and cs.status <> 'HIDDEN'
     and (cs.expires_at is null or cs.expires_at > now());

  if v_active_count >= 5 then
    raise exception 'ACTIVE_SCHEDULE_LIMIT';
  end if;

  select count(*) into v_daily_count
    from public.community_schedules cs
   where cs.creator_user_id = v_uid
     and cs.created_at >= now() - interval '24 hours';

  if v_daily_count >= 3 then
    raise exception 'DAILY_SCHEDULE_LIMIT';
  end if;

  if p_scope = 'WEEKLY' then
    v_expires_at := now() + interval '28 days';
  elsif p_date ~ '^\d{4}-\d{2}-\d{2}$' then
    v_expires_at := (p_date || ' 23:59:59+09')::timestamptz;
  else
    v_expires_at := now() + interval '2 days';
  end if;

  insert into public.community_schedules (
    id, room_id, room_snapshot, category, organization, title, scope,
    date, day, start_min, end_min, creator_token, creator_user_id,
    confirmations, status, verification_method, proof_summary, report_count, expires_at
  ) values (
    p_id, p_room_id, p_room_snapshot, p_category, trim(p_organization), trim(p_title), p_scope,
    case when p_scope = 'ONCE' then p_date else null end,
    case when p_scope = 'WEEKLY' then p_day else null end,
    p_start_min, p_end_min, p_creator_token, v_uid,
    1, v_status, v_method, v_summary, 0, v_expires_at
  );

  return query select p_id, v_status, v_expires_at;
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
  v_uid uuid := auth.uid();
begin
  delete from public.community_schedules
   where id = p_id
     and (
       (v_uid is not null and creator_user_id = v_uid)
       or (p_token is not null and char_length(p_token) >= 16 and creator_token = p_token)
     );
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
  v_uid uuid := auth.uid();
  v_row public.community_schedules%rowtype;
  v_inserted integer;
  v_next_count integer;
  v_required integer;
begin
  if not public.is_ajou_authenticated() then
    raise exception 'AJOU_AUTH_REQUIRED';
  end if;

  select * into v_row
    from public.community_schedules
   where id = p_id;

  if not found or v_row.status = 'HIDDEN' then
    raise exception 'SCHEDULE_NOT_FOUND';
  end if;

  if v_row.creator_user_id = v_uid then
    raise exception 'SELF_CONFIRM_FORBIDDEN';
  end if;

  insert into public.community_schedule_votes (schedule_id, user_id, vote_type, reason)
  values (p_id, v_uid, 'CONFIRM', '')
  on conflict (schedule_id, user_id, vote_type) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return v_row.confirmations;
  end if;

  v_required := case when v_row.scope = 'WEEKLY' then 4 else 3 end;

  update public.community_schedules
     set confirmations = confirmations + 1,
         status = case
           when status = 'APPROVED' or confirmations + 1 >= v_required then 'APPROVED'
           else 'PENDING'
         end
   where id = p_id
  returning confirmations into v_next_count;

  return v_next_count;
end;
$$;

create or replace function public.report_community_schedule(p_id text, p_reason text default '')
returns table(report_count integer, status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_schedules%rowtype;
  v_inserted integer;
begin
  if not public.is_ajou_authenticated() then
    raise exception 'AJOU_AUTH_REQUIRED';
  end if;

  select * into v_row
    from public.community_schedules
   where id = p_id;

  if not found then
    raise exception 'SCHEDULE_NOT_FOUND';
  end if;

  if v_row.creator_user_id = v_uid then
    raise exception 'SELF_REPORT_FORBIDDEN';
  end if;

  insert into public.community_schedule_votes (schedule_id, user_id, vote_type, reason)
  values (p_id, v_uid, 'REPORT', left(coalesce(p_reason, ''), 100))
  on conflict (schedule_id, user_id, vote_type) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return query select v_row.report_count, v_row.status;
    return;
  end if;

  return query
  update public.community_schedules cs
     set report_count = cs.report_count + 1,
         status = case when cs.report_count + 1 >= 2 then 'HIDDEN' else cs.status end
   where cs.id = p_id
  returning cs.report_count, cs.status;
end;
$$;

revoke all on function public.upvote_live_report(text) from public;
revoke all on function public.delete_live_report(text, text) from public;
revoke all on function public.submit_community_schedule(
  text, text, jsonb, text, text, text, text, text, text, integer, integer, text, text, text, text
) from public, anon;
revoke all on function public.delete_community_schedule(text, text) from public;
revoke all on function public.confirm_community_schedule(text) from public, anon;
revoke all on function public.report_community_schedule(text, text) from public, anon;

grant execute on function public.upvote_live_report(text) to anon, authenticated;
grant execute on function public.delete_live_report(text, text) to anon, authenticated;
grant execute on function public.submit_community_schedule(
  text, text, jsonb, text, text, text, text, text, text, integer, integer, text, text, text, text
) to authenticated;
grant execute on function public.delete_community_schedule(text, text) to anon, authenticated;
grant execute on function public.confirm_community_schedule(text) to authenticated;
grant execute on function public.report_community_schedule(text, text) to authenticated;
