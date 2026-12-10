-- Calorie Countdown: meal category on food entries (breakfast, lunch, dinner, snack).
alter table public.entries add column if not exists meal text
  check (meal in ('breakfast', 'lunch', 'dinner', 'snack'));
