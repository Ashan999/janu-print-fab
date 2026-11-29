begin;

create table if not exists public.product_color_stock (
  product_id uuid not null references public.products(id) on delete cascade,
  color_option_id uuid not null references public.product_color_options(id) on delete cascade,
  quantity integer not null default 0 check (quantity >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, color_option_id)
);

create index if not exists product_color_stock_alert_idx
  on public.product_color_stock (quantity, low_stock_threshold);

alter table public.product_color_stock enable row level security;

grant select on public.product_color_stock to anon, authenticated;
grant insert, update, delete on public.product_color_stock to authenticated;

drop policy if exists jpf_product_color_stock_read on public.product_color_stock;
create policy jpf_product_color_stock_read on public.product_color_stock
  for select to anon, authenticated
  using (
    (select public.jpf_app_is_admin())
    or exists (
      select 1
      from public.products p
      where p.id = product_color_stock.product_id
        and p.is_active = true
    )
  );

drop policy if exists jpf_product_color_stock_admin_insert on public.product_color_stock;
create policy jpf_product_color_stock_admin_insert on public.product_color_stock
  for insert to authenticated
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_color_stock_admin_update on public.product_color_stock;
create policy jpf_product_color_stock_admin_update on public.product_color_stock
  for update to authenticated
  using ((select public.jpf_app_is_admin()))
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_color_stock_admin_delete on public.product_color_stock;
create policy jpf_product_color_stock_admin_delete on public.product_color_stock
  for delete to authenticated
  using ((select public.jpf_app_is_admin()));

commit;
