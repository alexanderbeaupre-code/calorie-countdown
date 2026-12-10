-- Nutrients per 100 g for USDA foods, nutrient snapshots on logged entries,
-- and per-user favorites and recipes.

create table if not exists public.food_nutrients (
  id bigint primary key references public.foods (id) on delete cascade,
  n jsonb not null
);
alter table public.food_nutrients enable row level security;
drop policy if exists "food nutrients are public" on public.food_nutrients;
create policy "food nutrients are public" on public.food_nutrients for select using (true);
grant select on public.food_nutrients to anon, authenticated;

alter table public.entries add column if not exists nutrients jsonb;
alter table public.profiles add column if not exists favorites jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists recipes jsonb not null default '[]'::jsonb;

-- Search now returns each food's nutrients alongside it.
drop function if exists public.search_foods(text, int);
create function public.search_foods(q text, lim int default 25)
returns table (id bigint, name text, source text, category text, kcal_100g numeric, portions jsonb, nutrients jsonb)
language sql stable
set search_path = public, extensions
as $$
  with words as (
    select array_agg(w) as ws
    from regexp_split_to_table(lower(trim(q)), '\s+') as w
    where w <> ''
  )
  select f.id, f.name, f.source, f.category, f.kcal_100g, f.portions, fn.n
  from public.foods f
  cross join words
  left join public.food_nutrients fn on fn.id = f.id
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
