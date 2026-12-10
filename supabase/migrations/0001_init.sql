-- Countdown Calorie: initial schema.
-- Run in the Supabase SQL editor (or `supabase db push`). Every table is private to its owner
-- through row-level security: a signed-in user can only read and write their own rows.

-- One row per user: their stats and clock settings.
create table if not exists public.profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  weight_lb      numeric(5,1) not null check (weight_lb between 50 and 1000),
  goal_lb        numeric(5,1) not null check (goal_lb between 50 and 1000),
  height_in      numeric(4,1) not null check (height_in between 36 and 108),
  age            smallint     not null check (age between 18 and 120),
  sex            text         not null check (sex in ('m', 'f')),
  activity       numeric(4,3) not null check (activity between 1.0 and 2.5),
  deficit_target integer      not null check (deficit_target between 1 and 2000),
  burn_override  integer      check (burn_override between 800 and 8000),
  clock_mode     text         not null default 'today' check (clock_mode in ('today', 'overall')),
  created_at     timestamptz  not null default now(),
  updated_at     timestamptz  not null default now()
);

-- Food and exercise entries. `day` is the user's local calendar date when it was logged,
-- so the daily clock and calendar line up with the user's own midnight.
create table if not exists public.entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  day        date        not null,
  kind       text        not null check (kind in ('food', 'exercise')),
  kcal       integer     not null check (kcal between 1 and 10000),
  label      text        not null default '' check (char_length(label) <= 120),
  logged_at  timestamptz not null default now(),
  source     text        not null default 'manual' check (source in ('manual', 'apple_health', 'health_connect')),
  external_id text,      -- id of the sample in Apple Health / Health Connect, to avoid double imports
  created_at timestamptz not null default now()
);
create index if not exists entries_user_day on public.entries (user_id, day);
create unique index if not exists entries_external on public.entries (user_id, source, external_id) where external_id is not null;

-- At most one weigh-in per user per day (a later weigh-in that day replaces it).
create table if not exists public.weigh_ins (
  user_id    uuid         not null references auth.users (id) on delete cascade,
  day        date         not null,
  weight_lb  numeric(5,1) not null check (weight_lb between 50 and 1000),
  source     text         not null default 'manual' check (source in ('manual', 'apple_health', 'health_connect')),
  logged_at  timestamptz  not null default now(),
  primary key (user_id, day)
);

-- Keep updated_at current on profile edits.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Row-level security: owners only.
alter table public.profiles  enable row level security;
alter table public.entries   enable row level security;
alter table public.weigh_ins enable row level security;

create policy "own profile"   on public.profiles  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own entries"   on public.entries   for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own weigh-ins" on public.weigh_ins for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- API access for signed-in users. (Projects created without "Grant API access to new tables
-- automatically" need this.) Row-level security above still limits each user to their own rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.entries, public.weigh_ins to authenticated;
