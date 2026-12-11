-- Whether the person set the time by hand, for weigh-ins, readings and notes (like entries.time_set).
alter table public.weigh_ins add column if not exists time_set boolean not null default false;
alter table public.biometrics add column if not exists time_set boolean not null default false;
alter table public.notes add column if not exists time_set boolean not null default false;
