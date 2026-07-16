-- ============================================================
-- PROJECT ASCEND — SUPABASE SCHEMA (v2)
-- ============================================================
-- Run this once in your Supabase project's SQL Editor
-- (Dashboard → SQL Editor → New query → paste → Run).
--
-- Design decisions, briefly:
--  · One season, shared by everyone (table `season`, single row).
--    The calendar day is never computed per-user — it's read from
--    this one row. This is what makes "Felipe día 8 / Mari día 4"
--    structurally impossible instead of just "unlikely".
--  · `profiles` holds one row per real person (admin/felipe/mari),
--    keyed to a real Supabase Auth user. Personalization (theme,
--    volumes, photo...) lives here, per person, for real.
--  · `daily_progress` is one row per (person, day). Both people can
--    SELECT every row (needed for Team XP, the shared flame, and
--    the Signal notes) but can only INSERT/UPDATE their own row.
--    The admin can update any row (for corrections/testing).
--  · Ceremonies-seen and the sealed letter are shared (season-level),
--    matching the existing "team milestone" design, not per-user.
--  · Backups are admin-only, both to read and to write.
-- ============================================================

-- ---------- PROFILES ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','felipe','mari')) unique,
  display_name text not null default '',
  photo_url text,
  theme text not null default 'midnight',
  music_volume numeric not null default 0.7,
  sfx_volume numeric not null default 0.7,
  particle_intensity numeric not null default 1,
  glass_intensity numeric not null default 1,
  intro_seen_season int not null default 0,   -- last season number they've seen the intro for
  last_welcome_day int not null default 0,
  last_rank text not null default 'bronze',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- SEASON (single shared row, id is always 1) ----------
-- Management fields only — admin-only to write. Shared milestone
-- tracking (ceremonies seen, the sealed letter) lives in its own
-- table below, because those aren't "season management" and need
-- to be writable by Felipe/Mari too.
create table if not exists public.season (
  id int primary key default 1 check (id = 1),
  season_number int not null default 1,
  season_length int not null default 31,
  start_date date,
  paused_at date,
  dev_day_override int,
  ceremonies_locked jsonb not null default '[false,false,false,false]',
  order_pool_customized boolean not null default false,
  order_pool jsonb,
  nonneg_customized boolean not null default false,
  nonneg jsonb,
  pillars jsonb,
  updated_at timestamptz not null default now()
);
insert into public.season (id) values (1) on conflict (id) do nothing;

-- ---------- SEASON SHARED (writable by any participant) ----------
create table if not exists public.season_shared (
  id int primary key default 1 check (id = 1),
  seen_ceremonies jsonb not null default '[]',
  sealed_letter text default '',
  updated_at timestamptz not null default now()
);
insert into public.season_shared (id) values (1) on conflict (id) do nothing;

-- ---------- DAILY PROGRESS (one row per person per day) ----------
create table if not exists public.daily_progress (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  season_number int not null default 1,
  day int not null,
  orders jsonb not null default '{}',
  nonneg jsonb not null default '{}',
  reflection jsonb not null default '{"q1":"","q2":"","q3":""}',
  note text default '',
  closed boolean not null default false,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, season_number, day)
);

-- ---------- BACKUPS (admin-only) ----------
create table if not exists public.backups (
  id bigint generated always as identity primary key,
  label text not null default 'Manual',
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------- MENTOR IA (architecture ready, unused for now) ----------
create table if not exists public.mentor_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

-- ============================================================
-- updated_at auto-touch trigger (small quality-of-life helper)
-- ============================================================
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_season_touch on public.season;
create trigger trg_season_touch before update on public.season
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_season_shared_touch on public.season_shared;
create trigger trg_season_shared_touch before update on public.season_shared
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_progress_touch on public.daily_progress;
create trigger trg_progress_touch before update on public.daily_progress
  for each row execute function public.touch_updated_at();

-- ============================================================
-- AUTO-PROVISION PROFILES
-- The moment you create the felipe@ / mari@ / admin@ auth users
-- (Authentication → Users → Add user), this creates their matching
-- profiles row automatically — no manual INSERT needed.
-- ============================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
declare
  inferred_role text;
begin
  inferred_role := split_part(new.email, '@', 1);
  if inferred_role not in ('felipe','mari','admin') then
    return new; -- not one of our 3 fixed accounts, skip
  end if;
  insert into public.profiles (id, role, display_name)
  values (new.id, inferred_role, initcap(inferred_role))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table public.profiles enable row level security;
alter table public.season enable row level security;
alter table public.season_shared enable row level security;
alter table public.daily_progress enable row level security;
alter table public.backups enable row level security;
alter table public.mentor_messages enable row level security;

-- helper: is the current authenticated user the admin?
create or replace function public.is_admin()
returns boolean language sql stable as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- PROFILES: everyone signed in can read all three profiles
-- (you need to see your partner's name/photo). You can only edit
-- your own profile; the admin can edit any profile.
create policy "profiles are readable by any signed-in user"
  on public.profiles for select
  using (auth.uid() is not null);

create policy "users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin());

-- SEASON: everyone signed in can read it. Only the admin can write it.
create policy "season is readable by any signed-in user"
  on public.season for select
  using (auth.uid() is not null);

create policy "only admin can modify season"
  on public.season for update
  using (public.is_admin());

-- SEASON_SHARED: shared milestones (ceremonies seen, the sealed
-- letter) — any signed-in person can read and write these, since
-- they represent things Felipe or Mari record together, not
-- season management.
create policy "season_shared is readable by any signed-in user"
  on public.season_shared for select
  using (auth.uid() is not null);

create policy "season_shared is writable by any signed-in user"
  on public.season_shared for update
  using (auth.uid() is not null);

-- DAILY_PROGRESS: any signed-in user can read every row (needed for
-- Team XP / the flame / stats / Signal notes). You can only insert
-- or update your own rows; the admin can update any row.
create policy "progress is readable by any signed-in user"
  on public.daily_progress for select
  using (auth.uid() is not null);

create policy "users can insert their own progress"
  on public.daily_progress for insert
  with check (auth.uid() = user_id or public.is_admin());

create policy "users can update their own progress"
  on public.daily_progress for update
  using (auth.uid() = user_id or public.is_admin());

create policy "only admin can delete progress rows"
  on public.daily_progress for delete
  using (public.is_admin());

-- BACKUPS: admin only, full stop.
create policy "only admin can read backups"
  on public.backups for select
  using (public.is_admin());

create policy "only admin can write backups"
  on public.backups for insert
  with check (public.is_admin());

create policy "only admin can delete backups"
  on public.backups for delete
  using (public.is_admin());

-- MENTOR MESSAGES: you can read/write only your own conversation;
-- admin can read all (for future oversight/debugging).
create policy "users read their own mentor messages"
  on public.mentor_messages for select
  using (auth.uid() = user_id or public.is_admin());

create policy "users write their own mentor messages"
  on public.mentor_messages for insert
  with check (auth.uid() = user_id);

-- ============================================================
-- REALTIME
-- Enable realtime on the tables the UI needs to react to live.
-- ============================================================
alter publication supabase_realtime add table public.daily_progress;
alter publication supabase_realtime add table public.season;
alter publication supabase_realtime add table public.season_shared;
alter publication supabase_realtime add table public.profiles;
