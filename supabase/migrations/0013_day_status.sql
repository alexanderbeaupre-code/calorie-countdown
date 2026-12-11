-- Days with no food logged count as maintenance unless marked: 'fast' (ate nothing) or 'skip' (leave out).
create table if not exists public.day_status (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  status text not null check (status in ('fast','skip')),
  primary key (user_id, day)
);
alter table public.day_status enable row level security;
drop policy if exists "own day status" on public.day_status;
create policy "own day status" on public.day_status for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.day_status to authenticated;
