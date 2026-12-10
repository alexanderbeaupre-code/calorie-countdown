-- Foods each user has logged before, so search can show them first.
alter table public.profiles add column if not exists history jsonb not null default '[]'::jsonb;
