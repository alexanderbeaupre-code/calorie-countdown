-- Countdown Calorie: searchable food list (USDA FoodData Central, public domain / CC0).
-- Read-only for everyone; only the database owner loads data (via SQL editor or scripts).

create extension if not exists pg_trgm with schema extensions;

create table if not exists public.foods (
  id         bigint primary key,            -- USDA FDC id
  name       text        not null,
  source     text        not null check (source in ('survey', 'foundation', 'sr_legacy')),
  category   text        not null default '',
  kcal_100g  numeric(7,2) not null check (kcal_100g >= 0),
  -- [{ "label": "1 cup", "grams": 245 }, ...] — common portions, first is the default
  portions   jsonb       not null default '[]'::jsonb
);
create index if not exists foods_name_trgm on public.foods using gin (lower(name) extensions.gin_trgm_ops);

alter table public.foods enable row level security;
drop policy if exists "foods are public" on public.foods;
create policy "foods are public" on public.foods for select using (true);
grant select on public.foods to anon, authenticated;

-- Search: every word must appear in the name; rank by closeness, prefix match, and source
-- ("as eaten" survey foods first, since they read like real meals), then shorter names.
create or replace function public.search_foods(q text, lim int default 25)
returns setof public.foods
language sql stable
set search_path = public, extensions
as $$
  with words as (
    select array_agg(w) as ws
    from regexp_split_to_table(lower(trim(q)), '\s+') as w
    where w <> ''
  )
  select f.*
  from public.foods f, words
  where words.ws is not null
    and (select bool_and(lower(f.name) like '%' || w || '%') from unnest(words.ws) as w)
  order by
    similarity(lower(f.name), lower(trim(q)))
      + case when lower(f.name) like lower(trim(q)) || '%' then 0.3 else 0 end
      + case f.source when 'survey' then 0.15 when 'foundation' then 0.1 else 0 end
      desc,
    length(f.name)
  limit least(greatest(lim, 1), 50);
$$;
grant execute on function public.search_foods(text, int) to anon, authenticated;
