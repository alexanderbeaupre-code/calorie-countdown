-- Entries imported from a Cronometer export are tagged so they can be re-imported or removed as a set.
alter table public.entries drop constraint if exists entries_source_check;
alter table public.entries add constraint entries_source_check check (source = any (array['manual','apple_health','health_connect','cronometer']));
