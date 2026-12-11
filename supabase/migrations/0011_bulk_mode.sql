-- Bulk mode: a phase can gain weight (phase.kind = 'bulk').
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles add constraint profiles_plan_check check (plan in ('goal','maintain','cut','bulk'));
