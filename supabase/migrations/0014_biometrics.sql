-- Biometrics other than weight (weight stays in weigh_ins, which drives the trend and burn).
-- `source` lets readings from Apple Health land next to ones typed in.
create table if not exists public.biometrics (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('body_fat','waist','resting_hr','blood_pressure','glucose','sleep')),
  value numeric not null,
  value2 numeric, -- blood pressure: diastolic
  measured_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','apple_health')),
  created_at timestamptz not null default now()
);
create index if not exists biometrics_user_day on public.biometrics (user_id, day);
alter table public.biometrics enable row level security;
drop policy if exists "own biometrics" on public.biometrics;
create policy "own biometrics" on public.biometrics for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.biometrics to authenticated;
