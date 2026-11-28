begin;

create table if not exists public.product_color_options (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 40),
  hex_color text not null check (hex_color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists product_color_options_name_lower_uidx
  on public.product_color_options (lower(name));

alter table public.product_color_options enable row level security;

grant select on public.product_color_options to anon, authenticated;
grant insert, update, delete on public.product_color_options to authenticated;

drop policy if exists jpf_product_color_options_read on public.product_color_options;
create policy jpf_product_color_options_read on public.product_color_options
  for select to anon, authenticated
  using (is_active = true or (select public.jpf_app_is_admin()));

drop policy if exists jpf_product_color_options_admin_insert on public.product_color_options;
create policy jpf_product_color_options_admin_insert on public.product_color_options
  for insert to authenticated
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_color_options_admin_update on public.product_color_options;
create policy jpf_product_color_options_admin_update on public.product_color_options
  for update to authenticated
  using ((select public.jpf_app_is_admin()))
  with check ((select public.jpf_app_is_admin()));

drop policy if exists jpf_product_color_options_admin_delete on public.product_color_options;
create policy jpf_product_color_options_admin_delete on public.product_color_options
  for delete to authenticated
  using ((select public.jpf_app_is_admin()));

insert into public.product_color_options (name, hex_color, is_active, sort_order)
select defaults.name, defaults.hex_color, true, defaults.sort_order
from (values
  ('Black', '#111111', 0),
  ('White', '#ffffff', 1),
  ('Navy', '#1f2a44', 2),
  ('Charcoal', '#36454f', 3),
  ('Red', '#c0392b', 4),
  ('Olive', '#556b2f', 5),
  ('Heather Gray', '#b8bcc4', 6)
) as defaults(name, hex_color, sort_order)
where not exists (
  select 1
  from public.product_color_options existing
  where lower(existing.name) = lower(defaults.name)
);

commit;
