-- Users can add their own meal categories (e.g. "Dessert"), so meal is free text.
alter table public.entries drop constraint if exists entries_meal_check;
alter table public.entries add constraint entries_meal_check check (meal is null or char_length(meal) between 1 and 40);
alter table public.profiles add column if not exists meals jsonb not null default '[]'::jsonb;
