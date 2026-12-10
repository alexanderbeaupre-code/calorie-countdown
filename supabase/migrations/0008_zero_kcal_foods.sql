-- Zero-calorie foods (diet soda, black coffee, water) can be logged; exercise still needs at least 1 kcal.
alter table public.entries drop constraint if exists entries_kcal_check;
alter table public.entries add constraint entries_kcal_check check (kcal between 0 and 10000 and (kcal >= 1 or kind = 'food'));
