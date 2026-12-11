-- What the clock aims for: an open-ended goal, maintenance, or a dated cut phase.
alter table public.profiles add column if not exists plan text not null default 'goal' check (plan in ('goal','maintain','cut'));
alter table public.profiles add column if not exists phase jsonb; -- { start, end, lbs, startWeightLb }
