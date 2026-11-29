begin;

alter table public.products
  add column if not exists garment_category text not null default 'T-shirt',
  add column if not exists gsm integer;

create table if not exists public.product_stock_variants (
  product_id uuid not null references public.products(id) on delete cascade,
  size text not null check (size in ('S', 'M', 'L', 'XL', 'XXL')),
  color_option_id uuid not null references public.product_color_options(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, size, color_option_id)
);

create index if not exists product_stock_variants_alert_idx
  on public.product_stock_variants (quantity, low_stock_threshold);

alter table public.product_stock_variants enable row level security;

grant select on public.product_stock_variants to anon, authenticated;
grant insert, update, delete on public.product_stock_variants to authenticated;

drop policy if exists jpf_product_stock_variants_read on public.product_stock_variants;
create policy jpf_product_stock_variants_read on public.product_stock_variants
  for select to anon, authenticated
  using (
    (select public.jpf_app_is_admin())
    or exists (
      select 1 from public.products p
      where p.id = product_stock_variants.product_id and p.is_active = true
    )
  );

drop policy if exists jpf_product_stock_variants_admin_insert on public.product_stock_variants;
create policy jpf_product_stock_variants_admin_insert on public.product_stock_variants
  for insert to authenticated
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_stock_variants_admin_update on public.product_stock_variants;
create policy jpf_product_stock_variants_admin_update on public.product_stock_variants
  for update to authenticated
  using ((select public.jpf_app_is_admin()))
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_stock_variants_admin_delete on public.product_stock_variants;
create policy jpf_product_stock_variants_admin_delete on public.product_stock_variants
  for delete to authenticated
  using ((select public.jpf_app_is_admin()));

commit;
