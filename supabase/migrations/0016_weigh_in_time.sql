-- When the weigh-in was taken, so the log can show its time. Older rows have none.
alter table public.weigh_ins add column if not exists weighed_at timestamptz;
