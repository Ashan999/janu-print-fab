begin;

create table if not exists public.garment_stock_variants (
  category text not null check (length(btrim(category)) between 1 and 60),
  gsm integer not null default 0 check (gsm between 0 and 1000),
  size text not null check (size in ('S', 'M', 'L', 'XL', 'XXL')),
  color_option_id uuid not null references public.product_color_options(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  primary key (category, gsm, size, color_option_id)
);

create index if not exists garment_stock_variants_alert_idx
  on public.garment_stock_variants (quantity, low_stock_threshold);

alter table public.garment_stock_variants enable row level security;
grant select on public.garment_stock_variants to anon, authenticated;
grant insert, update, delete on public.garment_stock_variants to authenticated;

drop policy if exists jpf_garment_stock_variants_read on public.garment_stock_variants;
create policy jpf_garment_stock_variants_read on public.garment_stock_variants
  for select to anon, authenticated
  using (
    (select public.jpf_app_is_admin())
    or exists (
      select 1 from public.category_settings c
      where c.group_type = 'shirt_type'
        and c.label = garment_stock_variants.category
        and c.is_active = true
    )
  );

drop policy if exists jpf_garment_stock_variants_admin_insert on public.garment_stock_variants;
create policy jpf_garment_stock_variants_admin_insert on public.garment_stock_variants
  for insert to authenticated
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_garment_stock_variants_admin_update on public.garment_stock_variants;
create policy jpf_garment_stock_variants_admin_update on public.garment_stock_variants
  for update to authenticated
  using ((select public.jpf_app_is_admin()))
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_garment_stock_variants_admin_delete on public.garment_stock_variants;
create policy jpf_garment_stock_variants_admin_delete on public.garment_stock_variants
  for delete to authenticated
  using ((select public.jpf_app_is_admin()));

-- Carry existing per-design stock into a shared category/GSM inventory total.
with variant_rows as (
  select
    coalesce(nullif(btrim(p.shirt_type), ''), nullif(btrim(p.garment_category), ''), 'T-shirt') as category,
    coalesce(p.gsm, 0) as gsm,
    v.size,
    v.color_option_id,
    v.quantity,
    v.low_stock_threshold,
    v.updated_at
  from public.product_stock_variants v
  join public.products p on p.id = v.product_id
),
legacy_expanded as (
  select
    coalesce(nullif(btrim(p.shirt_type), ''), nullif(btrim(p.garment_category), ''), 'T-shirt') as category,
    coalesce(p.gsm, 0) as gsm,
    sizes.value as size,
    s.color_option_id,
    s.quantity,
    s.low_stock_threshold,
    s.updated_at,
    sizes.ordinality,
    count(*) over (partition by p.id, s.color_option_id) as size_count
  from public.product_color_stock s
  join public.products p on p.id = s.product_id
  cross join lateral jsonb_array_elements_text(
    case
      when jsonb_typeof(to_jsonb(p)->'available_sizes') = 'array'
        and jsonb_array_length(to_jsonb(p)->'available_sizes') > 0
        then to_jsonb(p)->'available_sizes'
      else '["S", "M", "L", "XL", "XXL"]'::jsonb
    end
  ) with ordinality as sizes(value, ordinality)
  where not exists (
    select 1 from public.product_stock_variants v where v.product_id = p.id
  )
),
legacy_rows as (
  select
    category,
    gsm,
    size,
    color_option_id,
    (quantity / size_count) + case when ordinality <= mod(quantity, size_count) then 1 else 0 end as quantity,
    (low_stock_threshold / size_count) + case when ordinality <= mod(low_stock_threshold, size_count) then 1 else 0 end as low_stock_threshold,
    updated_at
  from legacy_expanded
),
all_rows as (
  select * from variant_rows
  union all
  select * from legacy_rows
),
category_totals as (
  select category, gsm, size, color_option_id,
    sum(quantity)::integer as quantity,
    max(low_stock_threshold) as low_stock_threshold,
    max(updated_at) as updated_at
  from all_rows
  group by category, gsm, size, color_option_id
)
insert into public.garment_stock_variants
  (category, gsm, size, color_option_id, quantity, low_stock_threshold, updated_at)
select category, gsm, size, color_option_id, quantity, low_stock_threshold, coalesce(updated_at, now())
from category_totals
on conflict (category, gsm, size, color_option_id) do nothing;

commit;
