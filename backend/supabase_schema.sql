-- HOTFIX TYCOON v0.5 Leaderboard Table & RLS Policy
-- Public SELECT only for anon/authenticated; writes strictly via FastAPI service_role.

create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  user_key text not null unique,
  nickname text not null check (char_length(nickname) between 1 and 20),
  tier smallint not null check (tier between 1 and 4),
  solved_count integer not null default 0 check (solved_count >= 0),
  accuracy numeric(5, 2) not null default 0 check (accuracy >= 0 and accuracy <= 100),
  boss_clear_ms integer not null check (boss_clear_ms between 4000 and 65000),
  play_time_sec integer not null default 0 check (play_time_sec >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_leaderboard_rank
  on public.leaderboard (tier desc, solved_count desc, boss_clear_ms asc);

alter table public.leaderboard enable row level security;

drop policy if exists "Allow public read leaderboard" on public.leaderboard;
create policy "Allow public read leaderboard"
  on public.leaderboard
  for select
  to anon, authenticated
  using (true);

-- Explicitly no INSERT / UPDATE / DELETE policies for anon or authenticated.
-- FastAPI uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS after sanity checks.
