-- When the clock's day starts (0 = midnight, up to 6am) and an optional stop-eating time (minutes after midnight).
alter table public.profiles add column if not exists day_start_hour smallint not null default 0 check (day_start_hour between 0 and 6);
alter table public.profiles add column if not exists kitchen_close smallint check (kitchen_close between 0 and 1439);
