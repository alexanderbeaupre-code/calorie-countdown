-- Food logged ahead of time (pre-log): counts toward nothing until the person taps "Ate it".
alter table public.entries add column if not exists planned boolean not null default false;
