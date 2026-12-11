-- Goal mode: the daily deficit is worked out from the goal weight and this date.
alter table public.profiles add column if not exists goal_date date;
