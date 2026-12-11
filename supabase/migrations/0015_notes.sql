-- Notes and quick ratings (Hunger, Energy, Mood, or a kind the person adds).
-- `kind` is free text so people can add their own; `rating` is 1-5 for rating kinds, null for plain notes.
create table if not exists public.notes (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null check (char_length(kind) between 1 and 40),
  rating smallint check (rating between 1 and 5),
  text text not null default '' check (char_length(text) <= 2000),
  noted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists notes_user_day on public.notes (user_id, day);
alter table public.notes enable row level security;
drop policy if exists "own notes" on public.notes;
create policy "own notes" on public.notes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.notes to authenticated;
