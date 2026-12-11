-- Whether the person set an entry's time by hand (shown with a small icon in the log).
alter table public.entries add column if not exists time_set boolean not null default false;
