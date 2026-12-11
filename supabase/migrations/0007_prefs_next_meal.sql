-- Settings that don't need their own column (burn mode, manual burn, body fat %, meal plan, past
-- cuts and bulks) live in one jsonb blob. The clock also gets a "next meal" mode.
alter table public.profiles add column if not exists prefs jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_clock_mode_check;
alter table public.profiles add constraint profiles_clock_mode_check check (clock_mode in ('today', 'overall', 'meal'));
