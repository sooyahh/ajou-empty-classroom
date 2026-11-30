-- Supabase Schema for Ajou Empty Classroom Community Reports & Club Schedules
-- Run this SQL in Supabase Dashboard -> SQL Editor, then set:
--   VITE_SUPABASE_URL=https://<your-project>.supabase.co
--   VITE_SUPABASE_ANON_KEY=<your-anon-key>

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
  creator_token text not null
);

create index if not exists idx_community_schedules_room
  on public.community_schedules (room_id);

-- Row Level Security (Anonymous public read/write MVP policies)
alter table public.live_reports enable row level security;
alter table public.community_schedules enable row level security;

create policy "Anyone can read live reports"
  on public.live_reports for select using (true);

create policy "Anyone can insert live reports"
  on public.live_reports for insert with check (true);

create policy "Anyone can update live report upvotes"
  on public.live_reports for update using (true);

create policy "Anyone can delete live reports"
  on public.live_reports for delete using (true);

create policy "Anyone can read community schedules"
  on public.community_schedules for select using (true);

create policy "Anyone can insert community schedules"
  on public.community_schedules for insert with check (true);

create policy "Anyone can delete community schedules"
  on public.community_schedules for delete using (true);
